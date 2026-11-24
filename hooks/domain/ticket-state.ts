import type {
  ExternalBlocker,
  Ticket,
  TicketMode,
  TicketType,
  WayfinderMap,
} from './model'

export type TicketState =
  | { kind: 'done' }
  | { kind: 'in progress'; claimant: string }
  | {
      kind: 'blocked'
      /** Blockers of the map that are still open, or in error. */
      tickets: Ticket[]
      /** Blockers outside the map that read open. */
      externals: ExternalBlocker[]
      /** Blockers whose state cannot be read: they count as open. */
      unreadable: number
    }
  | { kind: 'ready' }

const isDone = (ticket: Ticket): boolean =>
  ticket.errors.length === 0 && !ticket.open

/**
 * The state of a ticket, or `null` for a ticket in error. In this order:
 * closed, claimed, blocked, ready. A blocker counts as open unless it reads
 * closed, so a ticket is never `ready` by default.
 */
export const ticketState = (ticket: Ticket, map: WayfinderMap): TicketState | null => {
  if (ticket.errors.length > 0) return null
  if (!ticket.open) return { kind: 'done' }
  if (ticket.claimant !== null) return { kind: 'in progress', claimant: ticket.claimant }

  const tickets: Ticket[] = []
  const externals: ExternalBlocker[] = []
  let unreadable = 0

  for (const blocker of ticket.blockers) {
    if (blocker.kind === 'external') {
      if (blocker.state === 'open') externals.push(blocker)
      if (blocker.state === 'unknown') unreadable += 1
      continue
    }

    const target = map.tickets.find(other => other.id === blocker.ticketId)
    if (target === undefined) unreadable += 1
    else if (!isDone(target)) tickets.push(target)
  }

  return tickets.length + externals.length + unreadable > 0
    ? { kind: 'blocked', tickets, externals, unreadable }
    : { kind: 'ready' }
}

/** The tickets that can be started now, in the order of the map. */
export const frontier = (map: WayfinderMap): Ticket[] =>
  map.tickets.filter(ticket => ticketState(ticket, map)?.kind === 'ready')

const DEFAULT_MODES: Record<TicketType, TicketMode> = {
  grilling: 'HITL',
  prototype: 'HITL',
  decision: 'HITL',
  research: 'AFK',
  task: 'unknown',
}

/** The mode of a ticket that states none. */
export const defaultMode = (type: TicketType): TicketMode => DEFAULT_MODES[type]
