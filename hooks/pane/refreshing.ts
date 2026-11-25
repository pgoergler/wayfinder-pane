import { lastReads, load, trackerKind, type LoadOptions, type PaneIo } from './loading'
import { dueRead, isWaiting } from './rhythm'

/**
 * Where the pane stands: never opened or closed (`absent`), opened but drawn
 * by no surface (`undrawn`), or drawn.
 */
export type PaneSeat = 'absent' | 'undrawn' | 'drawn'

/** What reading again asks of the engine, on top of loading the view. */
export interface RefreshIo extends PaneIo {
  /** Whether the person closed the pane in this session. */
  isClosed(): Promise<boolean>
  seat(): Promise<PaneSeat>
  open(): Promise<unknown>
  /** Says what went wrong where no pane can: the session's log. */
  report(message: string): unknown
}

/** The reads under way: the timer never starts one over another. */
let reading = 0

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/** Reads, and opens the pane a map just gave a reason to exist. */
const reread = async (io: RefreshIo, options: LoadOptions): Promise<void> => {
  reading += 1

  try {
    const seat = await io.seat()
    const view = await load(io, options)
    if (seat === 'absent' && view.kind !== 'no-map') await io.open()
  } finally {
    reading -= 1
  }
}

const reported = async (io: RefreshIo, source: string, work: () => Promise<void>): Promise<void> => {
  try {
    await work()
  } catch (error) {
    io.report(`Wayfinder: the ${source} could not read the maps: ${messageOf(error)}`)
  }
}

/**
 * One period of the timer. It reads nothing once the person closed the pane,
 * while no surface draws it, before a rate limit lifts, or over a read still
 * under way; else it reads what the rhythm of the tracker owes.
 */
export const onTick = (io: RefreshIo): Promise<void> =>
  reported(io, 'timer', async () => {
    if (reading > 0) return
    if (await io.isClosed()) return
    if ((await io.seat()) === 'undrawn') return

    const now = await io.now()
    const view = await io.view()
    const due = dueRead(view, trackerKind(), lastReads(), now)
    if (due === null) return

    await reread(io, { isPoll: due === 'poll' })
  })

/**
 * A read asked for by the person ("Refresh"): in full, nothing the tracker
 * kept is trusted. Not before a rate limit lifts: the answer is known.
 */
export const refreshNow = (io: RefreshIo): Promise<void> =>
  reported(io, 'refresh', async () => {
    if (isWaiting(await io.view(), await io.now())) return

    await reread(io, { isForced: true })
  })

/**
 * A read an event of the session asks for (the end of a turn, a surface that
 * attaches): as "Refresh", unless the person closed the pane.
 */
export const onSessionEvent = (io: RefreshIo): Promise<void> =>
  reported(io, 'session', async () => {
    if (await io.isClosed()) return
    if (isWaiting(await io.view(), await io.now())) return

    await reread(io, { isForced: true })
  })
