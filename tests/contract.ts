import { expect } from 'claude-code/testing'
import type { Ticket, WayfinderMap } from '../hooks/domain/model'
import { frontier, ticketState } from '../hooks/domain/ticket-state'

/**
 * The assertions of the port's contract test, run against each adapter on
 * its own form of the same scenario: one map, four tickets (2 to 5), ticket 3
 * claimed, ticket 2 closed, 3 blocked by 2, 4 by 3, 5 by 2 and 3.
 * Only `id` and `location` differ from one adapter to the other.
 */
export const expectContractScenario = (map: WayfinderMap): void => {
  const numberOf = (ticketId: string): number | undefined =>
    map.tickets.find(ticket => ticket.id === ticketId)?.number

  const blockerNumbers = (ticket: Ticket): (number | string | undefined)[] =>
    ticket.blockers
      .map(blocker =>
        blocker.kind === 'ticket' ? numberOf(blocker.ticketId) : blocker.label,
      )
      .sort()

  expect(map.ref.title).toBe('Carte — sonde')
  expect(map.errors).toEqual([])
  expect(map.notYetSpecified).toBe('')
  expect(map.outOfScope).toBe('')

  expect(
    map.tickets.map(ticket => ({
      number: ticket.number,
      title: ticket.title,
      type: ticket.type,
      mode: ticket.mode,
      open: ticket.open,
      claimant: ticket.claimant,
      blockers: blockerNumbers(ticket),
      errors: ticket.errors,
    })),
  ).toEqual([
    {
      number: 2,
      title: 'Recherche A',
      type: 'research',
      mode: 'AFK',
      open: false,
      claimant: null,
      blockers: [],
      errors: [],
    },
    {
      number: 3,
      title: 'Grilling B',
      type: 'grilling',
      mode: 'HITL',
      open: true,
      claimant: 'pgoergler',
      blockers: [2],
      errors: [],
    },
    {
      number: 4,
      title: 'Tâche C',
      type: 'task',
      mode: 'unknown',
      open: true,
      claimant: null,
      blockers: [3],
      errors: [],
    },
    {
      number: 5,
      title: 'Prototype D',
      type: 'prototype',
      mode: 'HITL',
      open: true,
      claimant: null,
      blockers: [2, 3],
      errors: [],
    },
  ])

  expect(map.tickets.map(ticket => ticketState(ticket, map)?.kind)).toEqual([
    'done',
    'in progress',
    'blocked',
    'blocked',
  ])
  expect(frontier(map)).toEqual([])
}
