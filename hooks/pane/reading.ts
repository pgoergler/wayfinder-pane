import { defaultMap } from '../domain/map-status'
import { isTrackerFailure, type MapRef, type Tracker } from '../domain/model'
import type { MapDocument, PaneView, TrackerKind } from './view'

export interface Reading {
  tracker: Tracker
  kind: TrackerKind
  /** The map to show, when the tracker still lists it: its `MapRef.id`. */
  remembered: string | undefined
  documentsOf(ref: MapRef): Promise<MapDocument[]>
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
}: Reading): Promise<PaneView> => {
  const summaries = await tracker.listMaps()
  if (isTrackerFailure(summaries)) return { kind: 'failure', failure: summaries }

  const shown =
    summaries.find(summary => summary.ref.id === remembered) ?? defaultMap(summaries)
  if (shown === undefined) return { kind: 'no-map' }

  const map = await tracker.readMap(shown.ref)
  if (isTrackerFailure(map)) return { kind: 'failure', failure: map }

  return { kind: 'map', tracker: kind, summaries, map, documents: await documentsOf(map.ref) }
}
