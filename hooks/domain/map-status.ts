import type { MapSummary, WayfinderMap } from './model'
import { ticketState } from './ticket-state'

export type MapStatus = 'in progress' | 'ready' | 'blocked' | 'needs charting' | 'done'

/** Whether a `Not yet specified` section holds more than comments and blanks. */
export const hasFog = (notYetSpecified: string): boolean =>
  notYetSpecified.replace(/<!--[\s\S]*?-->/g, '').trim() !== ''

export const summarizeMap = (map: WayfinderMap): MapSummary => {
  const summary: MapSummary = {
    ref: map.ref,
    open: 0,
    claimed: 0,
    ready: 0,
    hasFog: hasFog(map.notYetSpecified),
  }

  for (const ticket of map.tickets) {
    const state = ticketState(ticket, map)
    if (state?.kind !== 'done') summary.open += 1
    if (state?.kind === 'in progress') summary.claimed += 1
    if (state?.kind === 'ready') summary.ready += 1
  }

  return summary
}

export const mapStatus = (summary: MapSummary): MapStatus => {
  if (summary.claimed > 0) return 'in progress'
  if (summary.ready > 0) return 'ready'
  if (summary.open > 0) return 'blocked'

  return summary.hasFog ? 'needs charting' : 'done'
}

const DISPLAY_ORDER: readonly MapStatus[] = [
  'in progress',
  'ready',
  'blocked',
  'needs charting',
  'done',
]

/** The map shown when none was selected before: the one that most needs a look. */
export const defaultMap = (summaries: readonly MapSummary[]): MapSummary | undefined => {
  for (const status of DISPLAY_ORDER) {
    const found = summaries.find(summary => mapStatus(summary) === status)
    if (found !== undefined) return found
  }

  return undefined
}
