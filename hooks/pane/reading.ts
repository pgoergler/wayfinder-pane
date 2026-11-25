import { defaultMap, summarizeMap } from '../domain/map-status'
import { isTrackerFailure, type MapRef, type Tracker } from '../domain/model'
import type { MapDocument, PaneView, TrackerKind } from './view'

export interface Reading {
  tracker: Tracker
  kind: TrackerKind
  /** The map to show, when the tracker still lists it: its `MapRef.id`. */
  remembered: string | undefined
  documentsOf(ref: MapRef): Promise<MapDocument[]>
  /** The time of this read, in epoch milliseconds. */
  now: number
}

/**
 * One read of the tracker, as the pane draws it: the map remembered, else
 * the one that most needs a look. A failure of either call is the view.
 */
export const readView = async ({
  tracker,
  kind,
  remembered,
  documentsOf,
  now,
}: Reading): Promise<PaneView> => {
  const summaries = await tracker.listMaps()
  if (isTrackerFailure(summaries)) return { kind: 'failure', failure: summaries }

  const shown =
    summaries.find(summary => summary.ref.id === remembered) ?? defaultMap(summaries)
  if (shown === undefined) return { kind: 'no-map' }

  const map = await tracker.readMap(shown.ref)
  if (isTrackerFailure(map)) return { kind: 'failure', failure: map }

  return {
    kind: 'map',
    tracker: kind,
    summaries,
    map,
    documents: await documentsOf(map.ref),
    readAt: now,
    stale: null,
  }
}

type MapView = Extract<PaneView, { kind: 'map' }>

export interface Polling {
  tracker: Tracker
  kind: TrackerKind
  /** The map on show: read again, the maps around it taken as listed before. */
  shown: MapView
  documentsOf(ref: MapRef): Promise<MapDocument[]>
  now: number
}

/**
 * The read between two listings of the maps: the map on show, and the state
 * of the others where reading them costs nothing (local markdown; on GitHub
 * they wait for the next listing).
 *
 * `null` when a local map no longer reads: it may be gone, which only a
 * listing tells. A failure of GitHub is the answer: asking again would not help.
 */
export const pollView = async ({
  tracker,
  kind,
  shown,
  documentsOf,
  now,
}: Polling): Promise<PaneView | null> => {
  const map = await tracker.readMap(shown.map.ref)
  if (isTrackerFailure(map)) return kind === 'github' ? { kind: 'failure', failure: map } : null

  const summaries = []
  for (const summary of shown.summaries) {
    if (summary.ref.id === map.ref.id) {
      summaries.push(summarizeMap(map))
    } else if (kind === 'local-markdown') {
      const other = await tracker.readMap(summary.ref)
      if (isTrackerFailure(other)) return null
      summaries.push(summarizeMap(other))
    } else {
      summaries.push(summary)
    }
  }

  return {
    kind: 'map',
    tracker: kind,
    summaries,
    map,
    documents: await documentsOf(map.ref),
    readAt: now,
    stale: null,
  }
}
