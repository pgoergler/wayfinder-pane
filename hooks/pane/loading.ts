import { chooseAdapter } from '../domain/adapter-choice'
import type { MapRef, Tracker } from '../domain/model'
import { createGitHubTracker } from '../github/tracker'
import {
  createLocalMarkdownTracker,
  type LocalFiles,
  type RunProcess,
} from '../local-markdown/tracker'
import { listDocuments } from './documents'
import { conventionErrors, withoutFix } from './fixing'
import { pollView, readView } from './reading'
import { periodOf, type LastReads } from './rhythm'
import { TRACKER_DOCUMENT, type Launches, type PaneView, type Pulse, type TrackerKind } from './view'

/**
 * What loading the view asks of the engine. A hook builds it from its own `$`,
 * call by call: the engine itself is never handed over.
 */
export interface PaneIo {
  /** The folder of the session, absolute. */
  root(): Promise<string>
  files: LocalFiles & { exists(path: string): Promise<boolean> }
  run: RunProcess
  /** The time of the engine's clock, in epoch milliseconds. */
  now(): Promise<number>
  /** The plugin's store, kept between sessions. */
  stored(key: string): Promise<unknown>
  store(key: string, value: string): Promise<void>
  /** The view on show, and its replacement. */
  view(): Promise<PaneView>
  show(view: PaneView): Promise<unknown>
  /** Tells the loader a read just ended. */
  beat(pulse: Pulse): Promise<unknown>
  /** Rewrites the sessions the pane opened and waits on. */
  keep(change: (launches: Launches) => Launches): Promise<unknown>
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
/** The time of the load under way: the adapters read it without waiting. */
let clock = 0
const reads: LastReads = { readAt: 0, listedAt: 0 }

/** When the tracker was last asked: what the timer counts from. */
export const lastReads = (): LastReads => ({ ...reads })

/** The tracker last read; local markdown before any read. */
export const trackerKind = (): TrackerKind => connection?.kind ?? 'local-markdown'

const io = (): PaneIo => {
  if (current === undefined) throw new Error('the tracker was read outside a load')

  return current
}

const connect = (root: string, kind: TrackerKind): Connection => {
  if (connection?.root === root && connection.kind === kind) return connection

  const run: RunProcess = (argv, init) => io().run(argv, init)

  if (kind === 'github') {
    const tracker = createGitHubTracker({ run, root, now: () => clock })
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
  /**
   * A read of the timer between two listings of the maps: the map on show
   * alone. Without a map on show, the maps are listed all the same.
   */
  isPoll?: boolean
}

/**
 * Reads the tracker of the repository and shows the answer. Without `pick`
 * the map on show stays, else the one last chosen in this repository, else
 * the domain's default. A tracker document that names an unknown tracker is
 * shown as such: no adapter is tried in its place.
 *
 * A read that fails once a map was read keeps that map on show, marked stale
 * with the failure. A map read without a convention error stops "Fix" waiting.
 */
export const load = async (
  paneIo: PaneIo,
  { pick, isForced = false, isPoll = false }: LoadOptions = {},
): Promise<PaneView> => {
  current = paneIo
  let view: PaneView
  let shown: PaneView = { kind: 'unread' }
  let hasListed = true

  try {
    clock = await paneIo.now()
    shown = await paneIo.view()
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

      const stored = await paneIo.stored(selectionKey(root))
      const remembered =
        pick ??
        (shown.kind === 'map' ? shown.map.ref.id : typeof stored === 'string' ? stored : undefined)

      const documentsOf = (ref: MapRef) =>
        listDocuments(paneIo.files, root, kind === 'local-markdown' ? ref.location : null)

      const polled =
        isPoll && pick === undefined && shown.kind === 'map' && shown.tracker === kind
          ? await pollView({ tracker, kind, shown, documentsOf, now: clock })
          : null
      hasListed = polled === null
      view = polled ?? (await readView({ tracker, kind, remembered, documentsOf, now: clock }))
    }
  } catch (error) {
    // Nothing the adapters foresaw: shown as it came, never swallowed.
    view = { kind: 'failure', failure: { kind: 'unreachable', message: messageOf(error) } }
  }

  reads.readAt = clock
  if (hasListed) reads.listedAt = clock
  if (view.kind === 'failure' && shown.kind === 'map') view = { ...shown, stale: view.failure }

  await paneIo.show(view)
  // A read that finds no breach left ends the wait of "Fix", whatever its delay.
  if (view.kind === 'map' && view.stale === null && conventionErrors(view.map).length === 0) {
    const { map } = view
    await paneIo.keep(launches => withoutFix(launches, map))
  }
  await paneIo.beat({ at: clock, periodMs: periodOf(view, trackerKind(), clock) })

  return view
}
