import type { MapSummary, TrackerFailure, WayfinderMap } from '../domain/model'
import type { WayfinderPaneLaunches, WayfinderPanePulse, WayfinderPaneView } from '../../types'

/**
 * A document shown under a map. `path` opens it: relative to the folder of
 * the session. A folder is named, never opened; `missing` is a document the
 * repository is expected to hold and does not.
 */
export type MapDocument =
  | { kind: 'file'; label: string; path: string }
  | { kind: 'folder'; label: string }
  | { kind: 'missing'; label: string }

export type TrackerKind = 'local-markdown' | 'github'

/** Where a repository names its tracker, from the folder of the session. */
export const TRACKER_DOCUMENT = 'docs/agents/issue-tracker.md'

/** What the pane draws: the last answer of the tracker, whatever it was. */
export type PaneView =
  /** Nothing was read yet in this session. */
  | { kind: 'unread' }
  | { kind: 'no-map' }
  | { kind: 'failure'; failure: TrackerFailure }
  /** The tracker document names a tracker no adapter reads. */
  | { kind: 'unrecognized'; declared: string | null }
  | {
      kind: 'map'
      tracker: TrackerKind
      summaries: MapSummary[]
      map: WayfinderMap
      documents: MapDocument[]
      /** When the tracker last answered for this map, in epoch milliseconds. */
      readAt: number
      /**
       * Why the last read failed, `null` when it did not: the map is then the
       * one of `readAt`, kept on show.
       */
      stale: TrackerFailure | null
    }

/**
 * The last read, whatever asked for it, and how long the timer waits before
 * the next (`null` while it waits for a rate limit to lift): the loader.
 */
export interface Pulse {
  at: number
  periodMs: number | null
}

/**
 * A session the pane opened and waits on: `at` is the press, `waiting` the
 * tickets, unclaimed then, whose claim would show it started.
 */
export interface Launch {
  at: number
  waiting: string[]
}

/** The launches waited on, by `launchKey`. Local to the pane, never written to the tracker. */
export type Launches = Record<string, Launch>

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never

/**
 * Fails to compile when the `$.state` contract (`types/index.d.ts`, which
 * must be self-contained) and `PaneView` stop being the same type.
 */
export const VIEW_IS_THE_CONTRACT: Same<PaneView, WayfinderPaneView> = true
export const PULSE_IS_THE_CONTRACT: Same<Pulse, WayfinderPanePulse> = true
export const LAUNCHES_ARE_THE_CONTRACT: Same<Launches, WayfinderPaneLaunches> = true
