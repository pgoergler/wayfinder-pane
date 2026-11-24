import type { TicketMode } from '../domain/model'
import { RULES, TICKET_TYPES, TYPE_PREFIX } from '../local-markdown/rules'

/** The optional label that states the mode of a ticket. */
export const MODE_LABELS: Record<Exclude<TicketMode, 'unknown'>, string> = {
  HITL: `${TYPE_PREFIX}hitl`,
  AFK: `${TYPE_PREFIX}afk`,
}

/** How many nodes the adapter asks of a connection in one page. */
export const PAGE = 100

const code = (text: string): string => `\`${text}\``
const modeLabels = `${code(MODE_LABELS.HITL)} or ${code(MODE_LABELS.AFK)}`

/**
 * The rules a map kept on GitHub follows, each as the sentence shown when it
 * is broken. The two sections of a map are the ones of the local convention.
 */
export const GITHUB_RULES = {
  mapNotYetSpecified: RULES.mapNotYetSpecified,
  mapOutOfScope: RULES.mapOutOfScope,
  typeRequired: `A ticket carries a ${code(`${TYPE_PREFIX}<type>`)} label: ${TICKET_TYPES.slice(0, -1).join(', ')} or ${TICKET_TYPES.at(-1)}.`,
  typeOnce: `A ticket carries one ${code(`${TYPE_PREFIX}<type>`)} label, not several.`,
  modeOnce: `A ticket carries ${modeLabels}, not both.`,
  modeAgrees: `A ${modeLabels} label agrees with the type: grilling, prototype and decision are HITL, research is AFK.`,
  labelsRead: `A ticket carries at most ${PAGE} labels: the pane reads no more.`,
  blockersRead: `A ticket has at most ${PAGE} blockers: the pane reads no more.`,
} as const

export type GitHubRule = (typeof GITHUB_RULES)[keyof typeof GITHUB_RULES]
