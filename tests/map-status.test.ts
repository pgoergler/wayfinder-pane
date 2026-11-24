import { describe, expect, test } from 'claude-code/testing'
import {
  defaultMap,
  hasFog,
  mapStatus,
  summarizeMap,
  type MapStatus,
} from '../hooks/domain/map-status'
import type { MapSummary, Ticket } from '../hooks/domain/model'
import {
  blockedBy,
  BROKEN,
  CLAIMED,
  CLOSED,
  external,
  map,
  MAP_REF,
  ticket,
} from './builders'

const FOG = '- **Sharing the mod**: not sharp yet.'

describe('mapStatus of a map', () => {
  const cases: [string, Ticket[], string, MapStatus][] = [
    ['one claimed ticket: in progress', [ticket(1, CLAIMED), ticket(2)], '', 'in progress'],
    [
      'a claimed ticket that is closed does not count',
      [ticket(1, { ...CLAIMED, ...CLOSED }), ticket(2)],
      '',
      'ready',
    ],
    ['nothing claimed, one ready: ready', [ticket(1, CLOSED), ticket(2)], FOG, 'ready'],
    [
      'open tickets, all blocked: blocked',
      [ticket(1, { blockers: [external('unknown')] }), ticket(2, { blockers: [blockedBy(1)] })],
      '',
      'blocked',
    ],
    [
      'a ticket in error keeps the map from being done',
      [ticket(1, CLOSED), ticket(2, { ...BROKEN, ...CLOSED })],
      '',
      'blocked',
    ],
    ['all closed, fog left: needs charting', [ticket(1, CLOSED)], FOG, 'needs charting'],
    ['all closed, no fog: done', [ticket(1, CLOSED)], '', 'done'],
    ['all closed, fog is only a comment: done', [ticket(1, CLOSED)], '<!-- empty -->\n', 'done'],
    ['no ticket, fog: needs charting', [], FOG, 'needs charting'],
    ['no ticket, no fog: done', [], '', 'done'],
  ]

  for (const [name, tickets, notYetSpecified, expected] of cases) {
    test(name, () => {
      expect(mapStatus(summarizeMap(map(tickets, { notYetSpecified })))).toBe(expected)
    })
  }
})

describe('summarizeMap', () => {
  test('counts what the status needs', () => {
    const tickets = [
      ticket(1, CLOSED),
      ticket(2, CLAIMED),
      ticket(3),
      ticket(4),
      ticket(5, { blockers: [blockedBy(3)] }),
      ticket(6, BROKEN),
    ]

    expect(summarizeMap(map(tickets, { notYetSpecified: FOG }))).toEqual({
      ref: MAP_REF,
      open: 5,
      claimed: 1,
      ready: 2,
      hasFog: true,
    })
  })
})

describe('hasFog', () => {
  const cases: [string, string, boolean][] = [
    ['empty', '', false],
    ['blank lines', ' \n\n\t', false],
    ['a comment', '<!-- one line per patch of fog -->', false],
    ['a comment over several lines', '\n<!-- empty:\nboth became tickets -->\n', false],
    ['text', FOG, true],
    ['text after a comment', `<!-- fog -->\n${FOG}`, true],
  ]

  for (const [name, markdown, expected] of cases) {
    test(name, () => {
      expect(hasFog(markdown)).toBe(expected)
    })
  }
})

describe('defaultMap', () => {
  const summary = (id: string, counts: Partial<MapSummary>): MapSummary => ({
    ref: { ...MAP_REF, id },
    open: 0,
    claimed: 0,
    ready: 0,
    hasFog: false,
    ...counts,
  })
  const done = summary('done', {})
  const charting = summary('charting', { hasFog: true })
  const blocked = summary('blocked', { open: 2 })
  const ready = summary('ready', { open: 2, ready: 1 })
  const progress = summary('progress', { open: 2, ready: 1, claimed: 1 })
  const progress2 = summary('progress2', { open: 1, claimed: 1 })

  const cases: [string, MapSummary[], MapSummary | undefined][] = [
    ['no map', [], undefined],
    ['in progress first', [done, charting, blocked, ready, progress], progress],
    ['then ready', [done, charting, blocked, ready], ready],
    ['then blocked', [done, charting, blocked], blocked],
    ['then needs charting', [done, charting], charting],
    ['then done', [done], done],
    ['the first of the list among equals', [ready, progress2, progress], progress2],
  ]

  for (const [name, summaries, expected] of cases) {
    test(name, () => {
      expect(defaultMap(summaries)).toEqual(expected)
    })
  }
})
