import type {
  Blocker,
  ConventionError,
  MapRef,
  Ticket,
  TicketMode,
  TicketType,
  WayfinderMap,
} from '../domain/model'
import { defaultMode } from '../domain/ticket-state'
import { fold, parseDocument, sectionOf } from '../local-markdown/document'
import { MAP_LABEL, SECTIONS, TICKET_TYPES, TYPE_PREFIX } from '../local-markdown/rules'
import type { Connection, MapIssue, MapOutline, TicketNode, TicketOutline } from './queries'
import { GITHUB_RULES, MODE_LABELS, type GitHubRule } from './rules'

const namesOf = (labels: Connection<{ name: string }>): string[] =>
  labels.nodes.map(label => fold(label.name))

export const isMap = (issue: MapIssue): boolean => namesOf(issue.labels).includes(MAP_LABEL)

/** `id` is the number of the issue, `location` its URL. */
export const refOf = (issue: { number: number; title: string; url: string }): MapRef => ({
  id: String(issue.number),
  title: issue.title,
  location: issue.url,
})

const isCut = (connection: Connection<unknown>): boolean =>
  connection.totalCount > connection.nodes.length

const translateTicket = (node: TicketNode, siblings: ReadonlySet<number>): Ticket => {
  const rules: GitHubRule[] = []
  const names = namesOf(node.labels)
  if (isCut(node.labels)) rules.push(GITHUB_RULES.labelsRead)

  const types = TICKET_TYPES.filter(type => names.includes(`${TYPE_PREFIX}${type}`))
  const [type = 'task' satisfies TicketType] = types
  if (types.length === 0) rules.push(GITHUB_RULES.typeRequired)
  if (types.length > 1) rules.push(GITHUB_RULES.typeOnce)

  const modes = (['HITL', 'AFK'] as const).filter(mode => names.includes(MODE_LABELS[mode]))
  const [stated] = modes
  const expected = defaultMode(type)
  if (modes.length > 1) rules.push(GITHUB_RULES.modeOnce)
  if (types.length === 1 && modes.length === 1 && expected !== 'unknown' && stated !== expected) {
    rules.push(GITHUB_RULES.modeAgrees)
  }
  const mode: TicketMode = stated ?? expected

  if (isCut(node.blockedBy)) rules.push(GITHUB_RULES.blockersRead)
  // A blocker is named by its URL when it is a ticket of the map: `Ticket.id`.
  const blockers: Blocker[] = node.blockedBy.nodes.map(blocker =>
    siblings.has(blocker.number)
      ? { kind: 'ticket', ticketId: blocker.url }
      : {
          kind: 'external',
          label: blocker.title,
          url: blocker.url,
          state: blocker.state === 'CLOSED' ? 'closed' : 'open',
        },
  )

  const logins = node.assignees.nodes.map(assignee => assignee.login)
  const unnamed = node.assignees.totalCount - logins.length
  if (unnamed > 0) logins.push(`+${unnamed}`)

  return {
    id: node.url,
    number: node.number,
    title: node.title,
    type,
    mode,
    open: node.state !== 'CLOSED',
    claimant: logins.length === 0 ? null : logins.join(', '),
    blockers,
    errors: rules.map(rule => ({ file: node.url, rule })),
  }
}

const sectionsOf = (
  issue: { url: string; body: string },
): Pick<WayfinderMap, 'notYetSpecified' | 'outOfScope' | 'errors'> => {
  const document = parseDocument(issue.body)
  const notYetSpecified = sectionOf(document, SECTIONS.notYetSpecified)
  const outOfScope = sectionOf(document, SECTIONS.outOfScope)

  const errors: ConventionError[] = []
  if (notYetSpecified === null) {
    errors.push({ file: issue.url, rule: GITHUB_RULES.mapNotYetSpecified })
  }
  if (outOfScope === null) errors.push({ file: issue.url, rule: GITHUB_RULES.mapOutOfScope })

  return { notYetSpecified: notYetSpecified ?? '', outOfScope: outOfScope ?? '', errors }
}

/** The map of an issue read in full, its tickets by number. */
export const translateMap = (issue: MapIssue): WayfinderMap => {
  const siblings = new Set(issue.subIssues.nodes.map(node => node.number))

  return {
    ref: refOf(issue),
    tickets: issue.subIssues.nodes
      .map(node => translateTicket(node, siblings))
      .sort((a, b) => a.number - b.number),
    ...sectionsOf(issue),
  }
}

/**
 * A ticket as the light query knows it, for the domain to count: whether it
 * is open, claimed, blocked. Its type, its mode, the name of its claimant and
 * its blockers are fillers: every open blocker GitHub counts stands as an
 * anonymous one. Nothing here is meant to be shown.
 */
const outlineTicket = (outline: TicketOutline): Ticket => ({
  id: outline.url,
  number: outline.number,
  title: '',
  type: 'task',
  mode: 'unknown',
  open: outline.state !== 'CLOSED',
  claimant: outline.assignees.totalCount > 0 ? 'assigned' : null,
  blockers: Array.from({ length: outline.issueDependenciesSummary.blockedBy }, () => ({
    kind: 'external',
    label: '',
    state: 'open',
  })),
  errors: [],
})

/** The map of the light query: what `summarizeMap` reads, and no more. */
export const outlineMap = (outline: MapOutline): WayfinderMap => ({
  ref: refOf(outline),
  tickets: outline.subIssues.nodes.map(outlineTicket),
  ...sectionsOf(outline),
})
