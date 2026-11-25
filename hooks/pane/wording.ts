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

/** Whether a hint counts blockers that cannot be read: the count is its point, it is never cut. */
export const countsUnreadable = (state: TicketState | null): boolean =>
  state?.kind === 'blocked' && state.unreadable > 0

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

/** What an access failure means, and what the person can do about it. */
export interface FailureAdvice {
  why: string
  /** What to do, said before `command`. */
  act?: string
  /** A command to run in a terminal. */
  command?: string
}

const READ_WITH_GH = 'This repository keeps its maps on GitHub; the pane reads them with gh.'

export const FAILURE_ADVICE: Record<TrackerFailure['kind'], FailureAdvice> = {
  'tool-missing': {
    why: READ_WITH_GH,
    act: 'Install it, sign in, then refresh:',
    command: 'brew install gh && gh auth login',
  },
  'not-authenticated': {
    why: READ_WITH_GH,
    act: 'Sign in from a terminal, then refresh:',
    command: 'gh auth login',
  },
  'rate-limited': { why: 'GitHub refuses further reads for now. Nothing to do but wait.' },
  unreachable: { why: 'The tracker did not answer.' },
}

export const UNKNOWN_TRACKER_WHY =
  'The tracker document declares a tracker this pane cannot read. It reads « Local Markdown » and « GitHub ».'
export const UNKNOWN_TRACKER_RETRY = 'Read again when the document changes.'

/** How often the timer tries a tracker that failed: `Trying again every 30 s.` */
export const retryCadence = (kind: TrackerFailure['kind'], periodMs: number | null): string =>
  periodMs === null || periodMs <= 0
    ? ''
    : `${kind === 'unreachable' ? 'Trying' : 'Checked'} again every ${Math.round(periodMs / 1000)} s.`

/** A text as a Markdown code block, whatever backticks it holds. */
export const codeBlock = (text: string): string => {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map(run => run[0].length))
  const fence = '`'.repeat(Math.max(3, longest + 1))

  return `${fence}\n${text.replace(/\s+$/, '')}\n${fence}`
}

/** The last part of a path: the name of its file. */
export const fileName = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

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
