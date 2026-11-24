import type { ConventionError, Ticket, TicketMode, TicketType } from '../domain/model'
import { defaultMode } from '../domain/ticket-state'
import { fold, undressed, valuesOf, type MarkdownDocument } from './document'
import {
  CLOSED_STATUSES,
  KEYS,
  NONE,
  OPEN_STATUSES,
  RULES,
  TICKET_TYPES,
  TYPE_PREFIX,
  type Rule,
} from './rules'

/**
 * A ticket file translated on its own: everything but its blockers, which are
 * references to other files and are resolved against the whole map.
 */
export interface TicketDraft {
  ticket: Omit<Ticket, 'blockers'>
  /** The blockers as written, one per reference. */
  blockerReferences: string[]
}

const TYPE = new RegExp(`^${TYPE_PREFIX}([a-z]+)\\s*(?:\\(\\s*([a-z]+)\\s*\\))?$`)
const HISTORY = /\s\([^()]*\)$/
const NUMBER_PREFIX = /^(\d+)\s*[—–-]\s*(.+)$/
const BLOCKING_KEY = /bloqu|block|d[ée]pend/
const CLAIM_KEY = /r[ée]clam|claim|assign/

const isOneOf = <T extends string>(words: readonly T[], word: string): word is T =>
  (words as readonly string[]).includes(word)

const isNone = (value: string): boolean => NONE.includes(undressed(value))

/** The H1 of a ticket file, without the `NN — ` that repeats its number. */
export const ticketTitle = (title: string, number: number | null): string => {
  const prefixed = NUMBER_PREFIX.exec(title)
  if (prefixed === null || number === null) return title
  const [, written = '', rest = ''] = prefixed

  return Number(written) === number ? rest : title
}

/** Whether a `Status:` value reads open, closed, or cannot be read. */
export const statusOf = (value: string): 'open' | 'closed' | null => {
  const status = fold(undressed(value))
  if (OPEN_STATUSES.includes(status)) return 'open'
  if (CLOSED_STATUSES.includes(status)) return 'closed'

  return null
}

const readType = (
  value: string | undefined,
  broken: (rule: Rule) => void,
): { type: TicketType; mode: TicketMode } => {
  const unreadable = { type: 'task', mode: 'unknown' } as const
  if (value === undefined) {
    broken(RULES.typeRequired)

    return unreadable
  }

  const [, type = '', suffix] = TYPE.exec(fold(undressed(value))) ?? []
  const mode = suffix?.toUpperCase()
  if (
    !isOneOf(TICKET_TYPES, type) ||
    (mode !== undefined && mode !== 'HITL' && mode !== 'AFK')
  ) {
    broken(RULES.typeForm)

    return unreadable
  }

  const byDefault = defaultMode(type)
  if (mode !== undefined && byDefault !== 'unknown' && mode !== byDefault) {
    broken(RULES.typeMode)
  }

  return { type, mode: mode ?? byDefault }
}

const readBlockers = (
  value: string | undefined,
  broken: (rule: Rule) => void,
): string[] => {
  if (value === undefined || value === '') {
    broken(RULES.blockersRequired)

    return []
  }
  if (isNone(value)) return []

  const references = value.split(',').map(undressed)
  if (references.includes('')) broken(RULES.blockerList)
  if (references.some(reference => HISTORY.test(reference))) broken(RULES.blockerHistory)

  return references.filter(reference => reference !== '' && !HISTORY.test(reference))
}

export const translateTicket = (
  file: string,
  fileName: string,
  number: number,
  document: MarkdownDocument,
): TicketDraft => {
  const errors: ConventionError[] = []
  const broken = (rule: Rule): void => {
    if (!errors.some(error => error.rule === rule)) errors.push({ file, rule })
  }

  /** The value of a notion, its key and synonyms counted as one. */
  const once = (keys: readonly string[]): string | undefined => {
    const values = valuesOf(document, keys)
    if (values.length > 1) broken(RULES.headerOnce)

    return values[0]
  }

  if (document.title === null) broken(RULES.ticketTitle)

  const { type, mode } = readType(once(KEYS.type), broken)

  const written = once(KEYS.status)
  const status = written === undefined ? null : statusOf(written)
  if (written === undefined) broken(RULES.statusRequired)
  else if (status === null) broken(RULES.statusValue)
  const open = status !== 'closed'

  const accepted = (keys: readonly string[], key: string): boolean =>
    keys.map(fold).includes(key)
  const strayKey = (keys: readonly string[], notion: RegExp): boolean =>
    document.header.some(line => notion.test(line.key) && !accepted(keys, line.key))

  if (strayKey(KEYS.blockers, BLOCKING_KEY)) broken(RULES.blockersKey)
  const blockerReferences = readBlockers(once(KEYS.blockers), broken)

  // The claim of a closed ticket is ignored: nothing of it is read or checked.
  let claimant: string | null = null
  if (open) {
    if (strayKey(KEYS.claimant, CLAIM_KEY)) broken(RULES.claimKey)
    const claim = once(KEYS.claimant)
    if (claim === '') broken(RULES.claimValue)
    else if (claim !== undefined && !isNone(claim)) claimant = claim
  }

  return {
    ticket: {
      id: file,
      number,
      title: document.title === null ? fileName : ticketTitle(document.title, number),
      type,
      mode,
      open,
      claimant,
      errors,
    },
    blockerReferences,
  }
}
