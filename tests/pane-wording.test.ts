import { describe, expect, test } from 'claude-code/testing'
import { ticketState } from '../hooks/domain/ticket-state'
import { fromRoot, itemCount, markdownLink, rowHint, shortened } from '../hooks/pane/wording'
import { BROKEN, CLAIMED, CLOSED, blockedBy, external, map, ticket } from './builders'

describe('what explains the row of a ticket', () => {
  const blocked = ticket(4, {
    blockers: [blockedBy(1), blockedBy(8), blockedBy(99), external('open', 'Elsewhere'), external('unknown'), external('closed')],
  })
  const tickets = [
    ticket(1, CLOSED),
    ticket(2, CLAIMED),
    ticket(3, { mode: 'AFK' }),
    blocked,
    ticket(5),
    ticket(8),
    ticket(9, BROKEN),
  ]
  const the = map(tickets)
  const hint = (number: number) => {
    const found = tickets.find(one => one.number === number)!

    return rowHint(found, ticketState(found, the))
  }

  test('a ticket done explains itself', () => expect(hint(1)).toBe(''))
  test('a claimed ticket names who claimed it', () => expect(hint(2)).toBe('Paul'))
  test('a ready ticket says how it is worked', () => expect(hint(3)).toBe('AFK'))
  test('a ready ticket of unknown mode says nothing', () => expect(hint(5)).toBe(''))
  test('a blocked ticket names its open blockers and counts the unreadable ones', () =>
    expect(hint(4)).toBe('blocked by 08, Elsewhere, 2 unreadable references'))
  test('a ticket in error counts its errors', () => expect(hint(9)).toBe('1 error'))
})

describe('a Markdown link', () => {
  test('the whole label is the link', () =>
    expect(markdownLink('Le port', 'issues/03-port.md')).toBe('[Le port](issues/03-port.md)'))
  test('marks in the label stay text', () =>
    expect(markdownLink('a [b] *c* `d`', 'x.md')).toBe('[a \\[b\\] \\*c\\* \\`d\\`](x.md)'))
  test('a target with spaces is fenced', () =>
    expect(markdownLink('x', 'my notes/a (1).md')).toBe('[x](<my notes/a (1).md>)'))
})

describe('the count of a section', () => {
  test('nothing but a comment: none', () => expect(itemCount('<!-- vide -->\n')).toBe(0))
  test('top-level items, nested ones left out', () =>
    expect(itemCount('- a\n  - a1\n- b\n  suite\n')).toBe(2))
  test('prose: its paragraphs', () => expect(itemCount('Un.\n\nDeux.\n')).toBe(2))
})

describe('the links of a section of a local map', () => {
  test('a relative link is opened from the root', () =>
    expect(fromRoot('[a](issues/01-a.md) [b](../x.md)', '.scratch/m/MAP.md')).toBe(
      '[a](.scratch/m/issues/01-a.md) [b](.scratch/x.md)',
    ))
  test('an address, an anchor and an absolute path are kept', () => {
    const text = '[a](https://x.test/a) [b](#b) [c](/abs/c.md)'
    expect(fromRoot(text, '.scratch/m/MAP.md')).toBe(text)
  })
})

describe('a hint cut short', () => {
  test('a short one is kept as written', () => {
    expect(shortened('blocked by 03, 08')).toBe('blocked by 03, 08')
    expect(shortened('x'.repeat(24))).toBe('x'.repeat(24))
  })

  test('a long one ends on an ellipsis, 24 characters in all at most', () => {
    expect(shortened('session Claude Code « Construire le lancement » (2026-11-25)')).toBe(
      'session Claude Code « C…',
    )
    expect(shortened('Paul GOERGLER (session du 2026-11-25)')).toBe('Paul GOERGLER (session…')
  })
})
