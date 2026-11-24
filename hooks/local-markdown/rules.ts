import type { TicketType } from '../domain/model'

/**
 * The vocabulary of the local markdown convention. The adapter checks it, and
 * the "Wayfinding operations" section is written from it: one copy of each.
 */
export const MAP_FILE = 'map.md'
export const MAP_LABEL = 'wayfinder:map'
export const ISSUES_FOLDER = 'issues'

/** Folders never walked, at any depth. A nested path is one folder in another. */
export const NEVER_WALKED: readonly string[] = [
  '.git',
  'node_modules',
  'vendor',
  'target',
  '.venv',
  '__pycache__',
  '.claude/worktrees',
]

export const SECTIONS = {
  notYetSpecified: 'Not yet specified',
  outOfScope: 'Out of scope',
} as const

export const TICKET_TYPES: readonly TicketType[] = [
  'research',
  'prototype',
  'grilling',
  'task',
  'decision',
]

export const TYPE_PREFIX = 'wayfinder:'

export const OPEN_STATUSES: readonly string[] = [
  'open',
  'needs-triage',
  'needs-info',
  'ready-for-agent',
  'ready-for-human',
]

export const CLOSED_STATUSES: readonly string[] = ['closed', 'wontfix']

export const KEYS = {
  label: ['Label'],
  type: ['Type'],
  status: ['Status'],
  blockers: ['Bloqué par', 'Blocked by'],
  claimant: ['Réclamé par', 'Assignee'],
} as const satisfies Record<string, readonly string[]>

/** What says "none" in a header value. */
export const NONE: readonly string[] = ['—', '–', '-']

const code = (text: string): string => `\`${text}\``
const either = (keys: readonly string[]): string =>
  keys.map(key => code(`${key}:`)).join(' or ')
const list = (words: readonly string[]): string =>
  `${words.slice(0, -1).join(', ')} or ${words.at(-1)}`

/** The rules of the convention, each as the sentence shown when it is broken. */
export const RULES = {
  mapTitle: 'A map has an H1 title.',
  mapNotYetSpecified: `A map has a ${code(`## ${SECTIONS.notYetSpecified}`)} section.`,
  mapOutOfScope: `A map has an ${code(`## ${SECTIONS.outOfScope}`)} section.`,
  ticketTitle: 'A ticket has an H1 title.',
  headerOnce: 'A header key is written once in a ticket, its synonym included.',
  typeRequired: `${code('Type:')} is required.`,
  typeForm: `${code('Type:')} is ${code(`${TYPE_PREFIX}<type>`)} — ${list(TICKET_TYPES)} — with an optional ${code('(HITL)')} or ${code('(AFK)')} suffix.`,
  typeMode: `A ${code('(HITL)')} or ${code('(AFK)')} suffix agrees with the type: grilling, prototype and decision are HITL, research is AFK.`,
  statusRequired: `${code('Status:')} is required.`,
  statusValue: `${code('Status:')} is ${list(OPEN_STATUSES)} for an open ticket, ${list(CLOSED_STATUSES)} for a closed one.`,
  blockersRequired: `${either(KEYS.blockers)} is required: ${code('—')} for no blocker.`,
  blockersKey: `Blocking is written ${either(KEYS.blockers)}, under no other key.`,
  blockerList: 'Blockers are separated by commas, none left empty.',
  blockerHistory:
    'A blocker carries no history in parentheses: a closed blocker stays in the list as it is.',
  claimKey: `The claim is written ${either(KEYS.claimant)}, under no other key.`,
  claimValue: `${either(KEYS.claimant)} names who claimed the ticket, or holds ${code('—')} for nobody.`,
} as const

export type Rule = (typeof RULES)[keyof typeof RULES]
