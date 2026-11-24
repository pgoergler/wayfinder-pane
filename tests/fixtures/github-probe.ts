import type {
  BlockerNode,
  MapIssue,
  MapOutline,
  TicketNode,
} from '../../hooks/github/queries'

/**
 * The scenario of the port's contract test, as GitHub answered it to the
 * probe (`pgoergler/wayfinder-probe`, issues 1 to 5, recorded on 2026-11-24 in
 * `map-response.json`): one map, four tickets, one claimed, one closed, three
 * blockings.
 *
 * Copied from the recording, field for field, for what the adapter asks.
 * Derived by hand: `totalCount` and `pageInfo`, which the adapter's query
 * asks and the probe's did not. Left out: the last comment of each ticket,
 * `stateReason`, `closedAt` and `subIssuesSummary`, no longer asked.
 */
const PROBE = 'https://github.com/pgoergler/wayfinder-probe/issues'

export const PROBE_MAP_URL = `${PROBE}/1`
export const urlOf = (number: number): string => `${PROBE}/${number}`

const labelled = (...names: string[]): TicketNode['labels'] => ({
  totalCount: names.length,
  nodes: names.map(name => ({ name })),
})

const assignedTo = (...logins: string[]): TicketNode['assignees'] => ({
  totalCount: logins.length,
  nodes: logins.map(login => ({ login })),
})

const blockedBy = (...nodes: BlockerNode[]): TicketNode['blockedBy'] => ({
  totalCount: nodes.length,
  nodes,
})

const RESEARCH_A = (state: BlockerNode['state']): BlockerNode => ({
  number: 2,
  title: 'Recherche A',
  url: urlOf(2),
  state,
})

const GRILLING_B: BlockerNode = {
  number: 3,
  title: 'Grilling B',
  url: urlOf(3),
  state: 'OPEN',
}

export const PROBE_MAP: MapIssue = {
  number: 1,
  title: 'Carte — sonde',
  url: PROBE_MAP_URL,
  body: '## Destination\n\nSonde.\n\n## Decisions so far\n\n## Not yet specified\n\n## Out of scope',
  labels: labelled('wayfinder:map'),
  subIssues: {
    totalCount: 4,
    pageInfo: { hasNextPage: false, endCursor: 'Y3Vyc29yOnYyOpHPAAAAAYhjCs0=' },
    nodes: [
      {
        number: 2,
        title: 'Recherche A',
        url: urlOf(2),
        state: 'CLOSED',
        labels: labelled('wayfinder:research'),
        assignees: assignedTo(),
        blockedBy: blockedBy(),
      },
      {
        number: 3,
        title: 'Grilling B',
        url: urlOf(3),
        state: 'OPEN',
        labels: labelled('wayfinder:grilling'),
        assignees: assignedTo('pgoergler'),
        blockedBy: blockedBy(RESEARCH_A('CLOSED')),
      },
      {
        number: 4,
        title: 'Tâche C',
        url: urlOf(4),
        state: 'OPEN',
        labels: labelled('wayfinder:task'),
        assignees: assignedTo(),
        blockedBy: blockedBy(GRILLING_B),
      },
      {
        number: 5,
        title: 'Prototype D',
        url: urlOf(5),
        state: 'OPEN',
        labels: labelled('wayfinder:prototype'),
        assignees: assignedTo(),
        blockedBy: blockedBy(GRILLING_B, RESEARCH_A('CLOSED')),
      },
    ],
  },
}

/**
 * The same scenario as the light query "every map" answers it. DERIVED BY
 * HAND from the recording: the probe measured the cost of that query, it did
 * not keep its answer. `blockedBy` counts the open blockers only, as the
 * probe observed (issue 3: 0 of 1, issue 5: 1 of 2).
 */
export const PROBE_OUTLINE: MapOutline = {
  number: 1,
  title: PROBE_MAP.title,
  url: PROBE_MAP_URL,
  body: PROBE_MAP.body,
  subIssues: {
    totalCount: 4,
    nodes: [
      { number: 2, url: urlOf(2), state: 'CLOSED', assignees: { totalCount: 0 }, issueDependenciesSummary: { blockedBy: 0 } },
      { number: 3, url: urlOf(3), state: 'OPEN', assignees: { totalCount: 1 }, issueDependenciesSummary: { blockedBy: 0 } },
      { number: 4, url: urlOf(4), state: 'OPEN', assignees: { totalCount: 0 }, issueDependenciesSummary: { blockedBy: 1 } },
      { number: 5, url: urlOf(5), state: 'OPEN', assignees: { totalCount: 0 }, issueDependenciesSummary: { blockedBy: 1 } },
    ],
  },
}

/** The `ETag` of the REST listing of the sub-issues: weak, sent back as it came. */
export const PROBE_ETAG = 'W/"5c1b0f2a9d6e4b7a8c3d2e1f0a9b8c7d6e5f4a3b2c1d0e9f8a7b6c5d4e3f2a1b"'

/** The probe map with one ticket rewritten. */
export const withTicket = (
  number: number,
  edit: (ticket: TicketNode) => Partial<TicketNode>,
  map: MapIssue = PROBE_MAP,
): MapIssue => ({
  ...map,
  subIssues: {
    ...map.subIssues,
    nodes: map.subIssues.nodes.map(node =>
      node.number === number ? { ...node, ...edit(node) } : node,
    ),
  },
})

export { assignedTo, blockedBy, labelled }
