import type { Ticket, TrackerFailure } from '../domain/model'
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

/** The longest hint a row writes: the title of the ticket keeps the room. */
export const HINT_LENGTH = 24

/** A text cut to `length` characters, the last one an ellipsis when it was longer. */
export const shortened = (text: string, length: number = HINT_LENGTH): string => {
  const characters = [...text]

  return characters.length <= length
    ? text
    : `${characters.slice(0, length - 1).join('').trimEnd()}…`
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

/** What an access failure is called, whatever screen says it. */
export const FAILURE_TITLES: Record<TrackerFailure['kind'], string> = {
  'tool-missing': 'GitHub CLI not found',
  'not-authenticated': 'GitHub CLI is not signed in',
  'rate-limited': 'GitHub rate limit reached',
  unreachable: 'Tracker unreachable',
}

const twoDigits = (value: number): string => String(value).padStart(2, '0')

/** A time of day, to the second, on the clock of the machine: `14:02:11`. */
export const clockTime = (epochMs: number): string => {
  const date = new Date(epochMs)

  return [date.getHours(), date.getMinutes(), date.getSeconds()].map(twoDigits).join(':')
}

/** When a rate limit lifts: `Reading resumes at 14:32, in 12 min.` */
export const resumption = (resetAt: number, now: number): string => {
  const date = new Date(resetAt)
  const minutes = Math.max(1, Math.ceil((resetAt - now) / 60_000))

  return `Reading resumes at ${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}, in ${minutes} min.`
}
