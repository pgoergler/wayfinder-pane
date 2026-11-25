import { chooseAdapter } from '../domain/adapter-choice'
import type { Tracker } from '../domain/model'
import { createGitHubTracker } from '../github/tracker'
import {
  createLocalMarkdownTracker,
  type LocalFiles,
  type RunProcess,
} from '../local-markdown/tracker'
import { listDocuments } from './documents'
import { readView } from './reading'
import type { PaneView, TrackerKind } from './view'

export const TRACKER_DOCUMENT = 'docs/agents/issue-tracker.md'

/**
 * What loading the view asks of the engine. A hook builds it from its own `$`,
 * call by call: the engine itself is never handed over.
 */
export interface PaneIo {
  /** The folder of the session, absolute. */
  root(): Promise<string>
  files: LocalFiles & { exists(path: string): Promise<boolean> }
  run: RunProcess
  /** The time, in epoch milliseconds. */
  now(): number
  /** The plugin's store, kept between sessions. */
  stored(key: string): Promise<unknown>
  store(key: string, value: string): Promise<void>
  /** The view on show, and its replacement. */
  view(): Promise<PaneView>
  show(view: PaneView): Promise<unknown>
}

/** The tracker of a repository, kept between reads for the cache it holds. */
interface Connection {
  root: string
  kind: TrackerKind
  tracker: Tracker
  /** Drops what the tracker kept, so the next read is a full one. */
  forget(): void
}

let connection: Connection | undefined
/** The io of the hook now loading: a kept tracker reads through the latest one. */
let current: PaneIo | undefined

const io = (): PaneIo => {
  if (current === undefined) throw new Error('the tracker was read outside a load')

  return current
}

const connect = (root: string, kind: TrackerKind): Connection => {
  if (connection?.root === root && connection.kind === kind) return connection

  const run: RunProcess = (argv, init) => io().run(argv, init)

  if (kind === 'github') {
    const tracker = createGitHubTracker({ run, root, now: () => io().now() })
    connection = { root, kind, tracker, forget: () => tracker.forget() }
  } else {
    const tracker = createLocalMarkdownTracker({
      fs: {
        read: path => io().files.read(path),
        list: path => io().files.list(path),
        stat: path => io().files.stat(path),
      },
      run,
      root,
    })
    // The local adapter checks every file against its date at each read.
    connection = { root, kind, tracker, forget: () => undefined }
  }

  return connection
}

const selectionKey = (root: string): string => `selected-map:${root}`

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export interface LoadOptions {
  /** The map the person just chose: shown, and remembered for this repository. */
  pick?: string
  /** A read asked for by the person: nothing the tracker kept is trusted. */
  isForced?: boolean
}

/**
 * Reads the tracker of the repository and shows the answer. Without `pick`
 * the map on show stays, else the one last chosen in this repository, else
 * the domain's default. A tracker document that names an unknown tracker is
 * shown as such: no adapter is tried in its place.
 */
export const load = async (
  paneIo: PaneIo,
  { pick, isForced = false }: LoadOptions = {},
): Promise<PaneView> => {
  current = paneIo
  let view: PaneView

  try {
    const root = await paneIo.root()
    const document = `${root}/${TRACKER_DOCUMENT}`
    const choice = chooseAdapter(
      (await paneIo.files.exists(document)) ? await paneIo.files.read(document) : null,
    )

    if (choice.kind === 'unrecognized') {
      view = choice
    } else {
      const { tracker, kind, forget } = connect(root, choice.kind)
      if (isForced) forget()
      if (pick !== undefined) await paneIo.store(selectionKey(root), pick)

      const shown = await paneIo.view()
      const stored = await paneIo.stored(selectionKey(root))
      const remembered =
        pick ??
        (shown.kind === 'map' ? shown.map.ref.id : typeof stored === 'string' ? stored : undefined)

      view = await readView({
        tracker,
        kind,
        remembered,
        documentsOf: ref =>
          listDocuments(paneIo.files, root, kind === 'local-markdown' ? ref.location : null),
      })
    }
  } catch (error) {
    // Nothing the adapters foresaw: shown as it came, never swallowed.
    view = { kind: 'failure', failure: { kind: 'unreachable', message: messageOf(error) } }
  }

  await paneIo.show(view)

  return view
}
