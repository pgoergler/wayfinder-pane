import { summarizeMap } from '../domain/map-status'
import type {
  Blocker,
  ConventionError,
  MapRef,
  MapSummary,
  Ticket,
  Tracker,
  TrackerFailure,
  WayfinderMap,
} from '../domain/model'
import {
  fold,
  parseDocument,
  sectionOf,
  undressed,
  valuesOf,
  type MarkdownDocument,
} from './document'
import { basename, dirname, join } from './paths'
import {
  ISSUES_FOLDER,
  KEYS,
  MAP_FILE,
  MAP_LABEL,
  NEVER_WALKED,
  RULES,
  SECTIONS,
} from './rules'
import { statusOf, ticketTitle, translateTicket, type TicketDraft } from './ticket'

/** What `$.fs.stat` answers, as far as the adapter reads it. */
export interface FileStamp {
  kind: 'file' | 'dir' | 'other'
  size: number
  mtimeMs: number
  isLink: boolean
}

/** An entry of `$.fs.list`. */
export interface FileEntry extends FileStamp {
  name: string
}

/** The part of `$.fs` the adapter reads through: it never writes. */
export interface LocalFiles {
  read(path: string): Promise<string>
  list(path: string): Promise<FileEntry[]>
  stat(path: string): Promise<FileStamp>
}

/** `$.process.run`, as far as the adapter uses it. */
export type RunProcess = (
  argv: readonly string[],
  init?: { cwd?: string; env?: Record<string, string> },
) => Promise<{ exitCode: number; stdout: string; stderr: string }>

export interface LocalMarkdownDependencies {
  fs: LocalFiles
  /** Runs `git`, which lists the map files of a repository without a walk. */
  run: RunProcess
  /**
   * The folder of the session, absolute. Every path the tracker renders (`id`,
   * `location`, `file`, `url`) is relative to it. Empty: the working directory.
   */
  root: string
}

const GIT_MAP_FILES: readonly string[] = [
  'git',
  'ls-files',
  '-z',
  '--cached',
  '--others',
  '--',
  `:(icase,glob)**/${MAP_FILE}`,
]
const TICKET_FILE = /^(\d+)-.*\.md$/i

/** A rejection of `$.fs` or `$.process` carries its code in its message only. */
const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

const isAbsent = (error: unknown): boolean => /failed: (ENOENT|ENOTDIR)$/.test(messageOf(error))

const unreachable = (message: string): TrackerFailure => ({ kind: 'unreachable', message })

const isNeverWalked = (path: string): boolean => {
  const folded = `/${fold(path)}/`

  return NEVER_WALKED.some(folder => folded.includes(`/${folder}/`))
}

const isMapFile = (name: string): boolean => fold(name) === MAP_FILE

const isMap = (document: MarkdownDocument): boolean =>
  valuesOf(document, KEYS.label).some(value => fold(undressed(value)) === MAP_LABEL)

/**
 * The local markdown adapter of the `Tracker` port. It reads the maps of the
 * session folder by the convention of `WAYFINDING_OPERATIONS`, and keeps each
 * translated file in memory until its date or its size changes.
 */
export const createLocalMarkdownTracker = ({
  fs,
  run,
  root,
}: LocalMarkdownDependencies): Tracker => {
  const cache = new Map<string, { mtimeMs: number; size: number; document: MarkdownDocument }>()

  const onDisk = (path: string): string => join(root, path) || '.'

  const documentAt = async (
    path: string,
    stamp: { mtimeMs: number; size: number },
  ): Promise<MarkdownDocument> => {
    const cached = cache.get(path)
    if (cached?.mtimeMs === stamp.mtimeMs && cached.size === stamp.size) return cached.document

    const document = parseDocument(await fs.read(onDisk(path)))
    cache.set(path, { mtimeMs: stamp.mtimeMs, size: stamp.size, document })

    return document
  }

  /** The files named `map.md` under `folder`, the folders never walked left out. */
  const walk = async (folder: string): Promise<string[]> => {
    const found: string[] = []

    for (const entry of await fs.list(onDisk(folder))) {
      const path = join(folder, entry.name)
      if (entry.kind === 'dir' && !isNeverWalked(path)) found.push(...(await walk(path)))
      if (entry.kind === 'file' && isMapFile(entry.name)) found.push(path)
    }

    return found
  }

  /**
   * In a git repository, every map file, tracked or not, those git ignores
   * too (a tracker folder is often ignored); `null` outside one, or without
   * git: the folder is then walked. Either way the folders never walked are
   * left out, and they alone.
   */
  const mapFilesOfGit = async (): Promise<string[] | TrackerFailure | null> => {
    let result: Awaited<ReturnType<RunProcess>>
    try {
      result = await run(GIT_MAP_FILES, {
        ...(root === '' ? {} : { cwd: root }),
        env: { LC_ALL: 'C' },
      })
    } catch (error) {
      if (messageOf(error).includes('failed to start: ENOENT')) return null

      return unreachable(messageOf(error))
    }

    if (result.exitCode === 0) {
      return result.stdout
        .split('\0')
        .filter(path => path !== '' && isMapFile(basename(path)) && !isNeverWalked(dirname(path)))
    }
    if (result.stderr.includes('not a git repository')) return null

    return unreachable(result.stderr.trim() || `git ls-files exited with code ${result.exitCode}`)
  }

  const externalBlocker = async (reference: string, path: string): Promise<Blocker> => {
    const unknown: Blocker = { kind: 'external', label: reference, state: 'unknown' }
    if (reference.startsWith('/')) return unknown

    // Whatever keeps the target from being read, the reference is one the
    // adapter cannot resolve: it is rendered as written, and it blocks.
    const stamp = await fs.stat(onDisk(path)).catch(() => null)
    if (stamp?.kind !== 'file') return unknown
    const document = await documentAt(path, stamp).catch(() => null)
    const [status] = document === null ? [] : valuesOf(document, KEYS.status)
    const state = status === undefined ? null : statusOf(status)
    if (document === null || document.title === null || state === null) return unknown

    const [, number] = TICKET_FILE.exec(basename(path)) ?? []

    return {
      kind: 'external',
      label: ticketTitle(document.title, number === undefined ? null : Number(number)),
      url: path,
      state,
    }
  }

  const resolveBlocker = async (
    reference: string,
    issues: string,
    drafts: TicketDraft[],
  ): Promise<Blocker> => {
    if (/^\d+$/.test(reference)) {
      const numbered = drafts.filter(draft => draft.ticket.number === Number(reference))
      const [only] = numbered

      return only !== undefined && numbered.length === 1
        ? { kind: 'ticket', ticketId: only.ticket.id }
        : { kind: 'external', label: reference, state: 'unknown' }
    }

    const path = join(issues, reference)
    const sibling = drafts.find(draft => fold(draft.ticket.id) === fold(path))

    return sibling === undefined
      ? externalBlocker(reference, path)
      : { kind: 'ticket', ticketId: sibling.ticket.id }
  }

  const ticketsOf = async (location: string): Promise<Ticket[]> => {
    const folder = (await fs.list(onDisk(location))).find(
      entry => entry.kind === 'dir' && fold(entry.name) === ISSUES_FOLDER,
    )
    if (folder === undefined) return []

    const issues = join(location, folder.name)
    const drafts: TicketDraft[] = []
    for (const entry of await fs.list(onDisk(issues))) {
      const [, number] = TICKET_FILE.exec(entry.name) ?? []
      if (entry.kind !== 'file' || number === undefined) continue

      const file = join(issues, entry.name)
      drafts.push(translateTicket(file, entry.name, Number(number), await documentAt(file, entry)))
    }
    drafts.sort((a, b) => a.ticket.number - b.ticket.number)

    const tickets: Ticket[] = []
    for (const { ticket, blockerReferences } of drafts) {
      const blockers: Blocker[] = []
      for (const reference of blockerReferences) {
        blockers.push(await resolveBlocker(reference, issues, drafts))
      }
      tickets.push({ ...ticket, blockers })
    }

    return tickets
  }

  /** The map of the file at `path`, or `null` when that file is not a map. */
  const mapAt = async (path: string, stamp: FileStamp): Promise<WayfinderMap | null> => {
    const document = await documentAt(path, stamp)
    if (!isMap(document)) return null

    const location = dirname(path)
    const errors: ConventionError[] = []
    const broken = (rule: string): void => {
      errors.push({ file: path, rule })
    }

    if (document.title === null) broken(RULES.mapTitle)
    const notYetSpecified = sectionOf(document, SECTIONS.notYetSpecified)
    if (notYetSpecified === null) broken(RULES.mapNotYetSpecified)
    const outOfScope = sectionOf(document, SECTIONS.outOfScope)
    if (outOfScope === null) broken(RULES.mapOutOfScope)

    const ref: MapRef = {
      id: path,
      title: document.title ?? (location || '.'),
      location: location || '.',
    }

    return {
      ref,
      tickets: await ticketsOf(location),
      notYetSpecified: notYetSpecified ?? '',
      outOfScope: outOfScope ?? '',
      errors,
    }
  }

  return {
    listMaps: async () => {
      try {
        const listed = await mapFilesOfGit()
        if (listed !== null && !Array.isArray(listed)) return listed

        const summaries: MapSummary[] = []
        for (const path of [...new Set(listed ?? (await walk('')))]) {
          // A file git still tracks may be gone from the disk: it is no map.
          const stamp = await fs.stat(onDisk(path)).catch(error => {
            if (isAbsent(error)) return null
            throw error
          })
          const map = stamp === null ? null : await mapAt(path, stamp)
          if (map !== null) summaries.push(summarizeMap(map))
        }

        return summaries.sort((a, b) => (a.ref.location < b.ref.location ? -1 : 1))
      } catch (error) {
        return unreachable(messageOf(error))
      }
    },

    readMap: async ref => {
      try {
        return (
          (await mapAt(ref.id, await fs.stat(onDisk(ref.id)))) ??
          unreachable(
            `${ref.id} is no longer a wayfinder map: it has no \`Label: ${MAP_LABEL}\` line.`,
          )
        )
      } catch (error) {
        return unreachable(messageOf(error))
      }
    },
  }
}
