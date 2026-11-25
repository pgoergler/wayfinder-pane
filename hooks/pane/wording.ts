import type { Ticket } from '../domain/model'
import type { TicketState } from '../domain/ticket-state'
import { dirname, join } from '../local-markdown/paths'

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`

export const ticketNumber = (number: number): string => String(number).padStart(2, '0')

export const errorCount = (count: number): string => plural(count, 'error', 'errors')

/**
 * What explains the row of a ticket, at its right: who claimed it, what
 * blocks it, how a ready one is worked. A ticket done explains itself.
 */
export const rowHint = (ticket: Ticket, state: TicketState | null): string => {
  if (state === null) return errorCount(ticket.errors.length)

  switch (state.kind) {
    case 'done':
      return ''
    case 'in progress':
      return state.claimant
    case 'ready':
      return ticket.mode === 'unknown' ? '' : ticket.mode
    case 'blocked':
      return `blocked by ${[
        ...state.tickets.map(blocker => ticketNumber(blocker.number)),
        ...state.externals.map(blocker => blocker.label),
        ...(state.unreadable > 0
          ? [plural(state.unreadable, 'unreadable reference', 'unreadable references')]
          : []),
      ].join(', ')}`
  }
}

const MARKDOWN_MARKS = /[\\`*_[\]<>]/g

/** A Markdown link whose whole text is `label`: the app opens `target`. */
export const markdownLink = (label: string, target: string): string =>
  `[${label.replace(MARKDOWN_MARKS, '\\$&')}](${/[\s()]/.test(target) ? `<${target}>` : target})`

/** How many things a section of a map lists: its top-level items, else its paragraphs. */
export const itemCount = (markdown: string): number => {
  const text = markdown.replace(/<!--[\s\S]*?-->/g, '').trim()
  if (text === '') return 0

  const items = text.split(/\r?\n/).filter(line => /^([-*+]|\d+[.)])\s/.test(line)).length

  return items > 0 ? items : text.split(/\n\s*\n/).length
}

const RELATIVE_LINK = /\]\((?!<)(?![a-z][a-z0-9+.-]*:)(?![/#])([^)\s]+)\)/gi

/**
 * A section of a local map, its links made relative to the folder of the
 * session: the map writes them relative to itself, the app opens them from
 * the root.
 */
export const fromRoot = (markdown: string, mapFile: string): string =>
  markdown.replace(RELATIVE_LINK, (_, target: string) => `](${join(dirname(mapFile), target)})`)
