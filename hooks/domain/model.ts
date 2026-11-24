export type TicketType = 'research' | 'prototype' | 'grilling' | 'task' | 'decision'

export type TicketMode = 'HITL' | 'AFK' | 'unknown'

/** `location` is the folder of a local map, the URL of a GitHub one. */
export interface MapRef {
  id: string
  title: string
  location: string
}

/** A rule of the tracker convention that `file` breaks. */
export interface ConventionError {
  file: string
  rule: string
}

/** A blocker that is a ticket of the same map, named by its `Ticket.id`. */
export interface TicketBlocker {
  kind: 'ticket'
  ticketId: string
}

/**
 * A blocker outside the map. A reference the adapter cannot resolve is an
 * external blocker of state `unknown`, its `label` the text as written.
 */
export interface ExternalBlocker {
  kind: 'external'
  label: string
  url?: string
  state: 'open' | 'closed' | 'unknown'
}

export type Blocker = TicketBlocker | ExternalBlocker

/**
 * A ticket with `errors` is shown by its number and title only: the domain
 * gives it no state and reads none of its other fields.
 */
export interface Ticket {
  id: string
  number: number
  title: string
  type: TicketType
  mode: TicketMode
  open: boolean
  claimant: string | null
  blockers: Blocker[]
  errors: ConventionError[]
}

/** `notYetSpecified` and `outOfScope` are markdown, drawn as written. */
export interface WayfinderMap {
  ref: MapRef
  tickets: Ticket[]
  notYetSpecified: string
  outOfScope: string
  errors: ConventionError[]
}

/**
 * What `listMaps()` knows of each map: enough for its `MapStatus`.
 * Built by `summarizeMap`, so the counting rules stay in the domain.
 */
export interface MapSummary {
  ref: MapRef
  /** Tickets that are not `done`, tickets in error included. */
  open: number
  /** Tickets `in progress`. */
  claimed: number
  /** Tickets `ready`: the size of the frontier. */
  ready: number
  /** Whether `Not yet specified` holds anything. */
  hasFog: boolean
}

/** `message` is the exact message of the tracker. */
export type TrackerFailure =
  | {
      kind: 'tool-missing' | 'not-authenticated' | 'unreachable'
      message: string
    }
  | {
      kind: 'rate-limited'
      message: string
      /** When the tracker answers again, in epoch milliseconds. */
      resetAt: number
    }

export interface Tracker {
  listMaps(): Promise<MapSummary[] | TrackerFailure>
  readMap(ref: MapRef): Promise<WayfinderMap | TrackerFailure>
}

const FAILURE_KINDS: readonly string[] = [
  'tool-missing',
  'not-authenticated',
  'rate-limited',
  'unreachable',
] satisfies TrackerFailure['kind'][]

export const isTrackerFailure = (
  result: MapSummary[] | WayfinderMap | TrackerFailure,
): result is TrackerFailure =>
  'kind' in result && FAILURE_KINDS.includes(result.kind)
