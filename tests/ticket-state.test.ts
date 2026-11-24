import { describe, expect, test } from 'claude-code/testing'
import type {
  ExternalBlocker,
  Ticket,
  TicketMode,
  TicketType,
} from '../hooks/domain/model'
import {
  defaultMode,
  frontier,
  ticketState,
  type TicketState,
} from '../hooks/domain/ticket-state'
import {
  blockedBy,
  BROKEN,
  CLAIMED,
  CLOSED,
  external,
  map,
  ticket,
} from './builders'

const READY: TicketState = { kind: 'ready' }
const DONE: TicketState = { kind: 'done' }

const blocked = (
  tickets: Ticket[],
  externals: ExternalBlocker[] = [],
  unreadable = 0,
): TicketState => ({ kind: 'blocked', tickets, externals, unreadable })

describe('ticketState', () => {
  const open8 = ticket(8)
  const closed7 = ticket(7, CLOSED)
  const claimed6 = ticket(6, CLAIMED)
  const broken9 = ticket(9, BROKEN)
  const brokenClosed5 = ticket(5, { ...BROKEN, ...CLOSED })
  const others = [open8, closed7, claimed6, broken9, brokenClosed5]

  const cases: [string, Ticket, TicketState | null][] = [
    ['no blocker: ready', ticket(1), READY],
    ['closed: done', ticket(1, CLOSED), DONE],
    [
      'closed wins over claimed and blocked',
      ticket(1, { ...CLOSED, ...CLAIMED, blockers: [blockedBy(8)] }),
      DONE,
    ],
    ['claimed: in progress', ticket(1, CLAIMED), { kind: 'in progress', claimant: 'Paul' }],
    [
      'claimed wins over an open blocker',
      ticket(1, { ...CLAIMED, blockers: [blockedBy(8)] }),
      { kind: 'in progress', claimant: 'Paul' },
    ],
    ['open blocker: blocked', ticket(1, { blockers: [blockedBy(8)] }), blocked([open8])],
    ['closed blocker: ready', ticket(1, { blockers: [blockedBy(7)] }), READY],
    [
      'a claimed blocker is still open',
      ticket(1, { blockers: [blockedBy(6)] }),
      blocked([claimed6]),
    ],
    [
      'only the open blockers are named',
      ticket(1, { blockers: [blockedBy(7), blockedBy(8), blockedBy(6)] }),
      blocked([open8, claimed6]),
    ],
    [
      'a blocker in error counts as open',
      ticket(1, { blockers: [blockedBy(9)] }),
      blocked([broken9]),
    ],
    [
      'a blocker in error counts as open even when it reads closed',
      ticket(1, { blockers: [blockedBy(5)] }),
      blocked([brokenClosed5]),
    ],
    [
      'a blocker that is not in the map is an unreadable reference',
      ticket(1, { blockers: [blockedBy(42)] }),
      blocked([], [], 1),
    ],
    [
      'open external blocker: blocked, named',
      ticket(1, { blockers: [external('open', 'Other map')] }),
      blocked([], [external('open', 'Other map')]),
    ],
    ['closed external blocker: ready', ticket(1, { blockers: [external('closed')] }), READY],
    [
      'unknown external blocker: blocked, counted',
      ticket(1, { blockers: [external('unknown', 'see Paul')] }),
      blocked([], [], 1),
    ],
    [
      'every kind of blocker at once',
      ticket(1, {
        blockers: [
          blockedBy(8),
          external('unknown'),
          external('open'),
          external('unknown'),
          external('closed'),
          blockedBy(7),
        ],
      }),
      blocked([open8], [external('open')], 2),
    ],
    ['a ticket in error has no state', ticket(1, BROKEN), null],
    ['a closed ticket in error has no state', ticket(1, { ...BROKEN, ...CLOSED }), null],
  ]

  for (const [name, subject, expected] of cases) {
    test(name, () => {
      expect(ticketState(subject, map([subject, ...others]))).toEqual(expected)
    })
  }
})

describe('frontier', () => {
  test('the ready tickets, in the order of the map', () => {
    const ready3 = ticket(3)
    const ready1 = ticket(1, { blockers: [blockedBy(2)] })
    const tickets = [
      ready3,
      ticket(2, CLOSED),
      ready1,
      ticket(4, CLAIMED),
      ticket(5, { blockers: [blockedBy(3)] }),
      ticket(6, BROKEN),
      ticket(7, { blockers: [external('unknown')] }),
    ]

    expect(frontier(map(tickets))).toEqual([ready3, ready1])
  })

  test('empty when nothing is ready', () => {
    expect(frontier(map([ticket(1, CLOSED), ticket(2, CLAIMED)]))).toEqual([])
    expect(frontier(map([]))).toEqual([])
  })
})

describe('defaultMode', () => {
  const cases: [TicketType, TicketMode][] = [
    ['grilling', 'HITL'],
    ['prototype', 'HITL'],
    ['decision', 'HITL'],
    ['research', 'AFK'],
    ['task', 'unknown'],
  ]

  for (const [type, mode] of cases) {
    test(`${type}: ${mode}`, () => {
      expect(defaultMode(type)).toBe(mode)
    })
  }
})
