import type { PaneView, TrackerKind } from './view'

/** How often the timer reads a tracker, in milliseconds. */
export interface Rhythm {
  /** The map on show; in local markdown, the state of the other maps too. */
  pollMs: number
  /** The list of the maps: new ones, and on GitHub the state of the others. */
  discoveryMs: number
}

export const RHYTHMS: Record<TrackerKind, Rhythm> = {
  'local-markdown': { pollMs: 5_000, discoveryMs: 60_000 },
  // The poll is one conditional request, free while the `ETag` holds; the
  // adapter reads the map in full every five minutes by itself.
  github: { pollMs: 30_000, discoveryMs: 300_000 },
}

/** The period of the timer: the shortest rhythm, every other a multiple of it. */
export const TICK_MS = 5_000

/** A tick comes a little early or late: a read due within half a tick is due. */
const TOLERANCE_MS = TICK_MS / 2

/** When the tracker was last asked, in epoch milliseconds. */
export interface LastReads {
  /** Any read. */
  readAt: number
  /** A read that listed the maps. */
  listedAt: number
}

/**
 * When a tracker that refused for a rate limit answers again, `null` when
 * the view carries no such refusal.
 */
export const resumesAt = (view: PaneView): number | null => {
  const failure =
    view.kind === 'failure' ? view.failure : view.kind === 'map' ? view.stale : null

  return failure?.kind === 'rate-limited' ? failure.resetAt : null
}

export const isWaiting = (view: PaneView, now: number): boolean => {
  const at = resumesAt(view)

  return at !== null && now < at
}

/**
 * How long the timer leaves a view before reading again, `null` while it
 * waits for a rate limit to lift.
 */
export const periodOf = (view: PaneView, kind: TrackerKind, now: number): number | null => {
  if (isWaiting(view, now)) return null

  switch (view.kind) {
    case 'unread':
      return 0
    case 'unrecognized':
      // Read again when the tracker document changes: a local file.
      return RHYTHMS['local-markdown'].pollMs
    case 'no-map':
      return RHYTHMS[kind].discoveryMs
    case 'failure':
    case 'map':
      return RHYTHMS[kind].pollMs
  }
}

/** `full` lists the maps then reads the one on show, `poll` reads it alone. */
export type DueRead = 'full' | 'poll' | null

/** The read the timer owes a view now, if any. */
export const dueRead = (
  view: PaneView,
  kind: TrackerKind,
  { readAt, listedAt }: LastReads,
  now: number,
): DueRead => {
  const period = periodOf(view, kind, now)
  if (period === null) return null

  const isDue = (since: number, every: number) => now - since >= every - TOLERANCE_MS

  // A stale map retries the whole read: what failed may be the listing.
  if (view.kind !== 'map' || view.stale !== null) return isDue(readAt, period) ? 'full' : null
  if (isDue(listedAt, RHYTHMS[kind].discoveryMs)) return 'full'

  return isDue(readAt, period) ? 'poll' : null
}
