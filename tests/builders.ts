import type {
  Blocker,
  ExternalBlocker,
  MapRef,
  Ticket,
  WayfinderMap,
} from '../hooks/domain/model'

export const MAP_REF: MapRef = {
  id: 'pane',
  title: 'A pane',
  location: '.scratch/pane',
}

export const ticket = (number: number, overrides: Partial<Ticket> = {}): Ticket => ({
  id: `t${number}`,
  number,
  title: `Ticket ${number}`,
  type: 'task',
  mode: 'unknown',
  open: true,
  claimant: null,
  blockers: [],
  errors: [],
  ...overrides,
})

export const blockedBy = (number: number): Blocker => ({
  kind: 'ticket',
  ticketId: `t${number}`,
})

export const external = (
  state: ExternalBlocker['state'],
  label = 'Elsewhere',
): ExternalBlocker => ({ kind: 'external', label, state })

export const map = (
  tickets: Ticket[],
  overrides: Partial<WayfinderMap> = {},
): WayfinderMap => ({
  ref: MAP_REF,
  tickets,
  notYetSpecified: '',
  outOfScope: '',
  errors: [],
  ...overrides,
})

export const CLOSED: Partial<Ticket> = { open: false }
export const CLAIMED: Partial<Ticket> = { claimant: 'Paul' }
export const BROKEN: Partial<Ticket> = {
  errors: [{ file: 'issues/09-x.md', rule: 'Status is required' }],
}
