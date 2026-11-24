import { describe, expect, test } from 'claude-code/testing'
import {
  isTrackerFailure,
  type MapRef,
  type Ticket,
  type WayfinderMap,
} from '../hooks/domain/model'
import { frontier, ticketState } from '../hooks/domain/ticket-state'
import { MAP_QUERY, type MapIssue, type TicketNode } from '../hooks/github/queries'
import { GITHUB_RULES } from '../hooks/github/rules'
import { createGitHubTracker } from '../hooks/github/tracker'
import {
  clock,
  fieldOf,
  isMapRead,
  mapAnswer,
  probeGh,
  ROOT,
  type FakeGh,
} from './fake-gh'
import {
  assignedTo,
  blockedBy,
  labelled,
  PROBE_MAP,
  PROBE_MAP_URL,
  urlOf,
  withTicket,
} from './fixtures/github-probe'

const REF: MapRef = { id: '1', title: 'Carte — sonde', location: PROBE_MAP_URL }

const trackerOver = (gh: FakeGh) =>
  createGitHubTracker({ run: gh.run, root: ROOT, now: clock().now })

const readMap = async (issue: MapIssue): Promise<WayfinderMap> => {
  const result = await trackerOver(probeGh({ map: () => mapAnswer(issue) })).readMap(REF)
  if (isTrackerFailure(result)) throw new Error(`unexpected failure: ${result.message}`)

  return result
}

const ticketOf = async (
  number: number,
  edit: (ticket: TicketNode) => Partial<TicketNode>,
): Promise<Ticket> => {
  const map = await readMap(withTicket(number, edit))
  const ticket = map.tickets.find(candidate => candidate.number === number)
  if (ticket === undefined) throw new Error(`no ticket ${number}`)

  return ticket
}

const rulesOf = (ticket: Ticket): string[] => ticket.errors.map(error => error.rule)

describe('reading a map on GitHub', () => {
  test('the map is named by its issue: number as id, URL as location', async () => {
    expect((await readMap(PROBE_MAP)).ref).toEqual(REF)
  })

  test('a ticket is named by the URL of its issue', async () => {
    expect((await readMap(PROBE_MAP)).tickets.map(ticket => ticket.id)).toEqual([
      urlOf(2),
      urlOf(3),
      urlOf(4),
      urlOf(5),
    ])
  })

  test('the map is asked by one GraphQL query, run in the session folder', async () => {
    const gh = probeGh()
    await trackerOver(gh).readMap(REF)
    const [read, ...others] = gh.calls.filter(isMapRead)

    expect(others).toEqual([])
    expect(read).toEqual({
      argv: [
        'gh',
        'api',
        '-i',
        'graphql',
        '-F',
        'owner={owner}',
        '-F',
        'repo={repo}',
        '-F',
        'map=1',
        '-f',
        `query=${MAP_QUERY}`,
      ],
      cwd: ROOT,
    })
  })

  test('tickets are rendered by number, whatever the order GitHub gives', async () => {
    const map = await readMap({
      ...PROBE_MAP,
      subIssues: { ...PROBE_MAP.subIssues, nodes: PROBE_MAP.subIssues.nodes.toReversed() },
    })

    expect(map.tickets.map(ticket => ticket.number)).toEqual([2, 3, 4, 5])
  })

  test('a map without a sub-issue has no ticket', async () => {
    const map = await readMap({
      ...PROBE_MAP,
      subIssues: { totalCount: 0, pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
    })

    expect(map.tickets).toEqual([])
    expect(map.errors).toEqual([])
  })

  test('a map longer than a page is read page after page', async () => {
    const [first, ...rest] = PROBE_MAP.subIssues.nodes
    if (first === undefined) throw new Error('the probe map has tickets')
    const cursors: (string | undefined)[] = []
    const gh = probeGh({
      map: call => {
        const cursor = fieldOf(call, 'after')
        cursors.push(cursor)

        return mapAnswer({
          ...PROBE_MAP,
          subIssues:
            cursor === undefined
              ? { totalCount: 4, pageInfo: { hasNextPage: true, endCursor: 'page-2' }, nodes: [first] }
              : { totalCount: 4, pageInfo: { hasNextPage: false, endCursor: 'end' }, nodes: rest },
        })
      },
    })

    const map = await trackerOver(gh).readMap(REF)
    if (isTrackerFailure(map)) throw new Error(map.message)

    expect(cursors).toEqual([undefined, 'page-2'])
    expect(map.tickets.map(ticket => ticket.number)).toEqual([2, 3, 4, 5])
    expect(map.tickets[1]?.blockers).toEqual([{ kind: 'ticket', ticketId: urlOf(2) }])
  })
})

describe('the sections of a map on GitHub', () => {
  test('the two sections are rendered as written in the body of the issue', async () => {
    const map = await readMap({
      ...PROBE_MAP,
      body: '## Destination\n\nSonde.\n\n## Not yet specified\n\n- Le nom.\n\n## Out of scope\n\n- **Linear**.\n',
    })

    expect(map.notYetSpecified).toBe('- Le nom.')
    expect(map.outOfScope).toBe('- **Linear**.')
    expect(map.errors).toEqual([])
  })

  test('a missing section is an error of the map, the map still read', async () => {
    const map = await readMap({ ...PROBE_MAP, body: '## Destination\n\nSonde.\n' })

    expect(map.errors).toEqual([
      { file: PROBE_MAP_URL, rule: GITHUB_RULES.mapNotYetSpecified },
      { file: PROBE_MAP_URL, rule: GITHUB_RULES.mapOutOfScope },
    ])
    expect(map.tickets).toHaveLength(4)
  })
})

describe('translating the labels of a ticket', () => {
  const MODES: [string, string[], Ticket['type'], Ticket['mode']][] = [
    ['a research is AFK', ['wayfinder:research'], 'research', 'AFK'],
    ['a grilling is HITL', ['wayfinder:grilling'], 'grilling', 'HITL'],
    ['a prototype is HITL', ['wayfinder:prototype'], 'prototype', 'HITL'],
    ['a decision is HITL', ['wayfinder:decision'], 'decision', 'HITL'],
    ['a task alone has no mode', ['wayfinder:task'], 'task', 'unknown'],
    ['a task labelled hitl is HITL', ['wayfinder:task', 'wayfinder:hitl'], 'task', 'HITL'],
    ['a task labelled afk is AFK', ['wayfinder:afk', 'wayfinder:task'], 'task', 'AFK'],
    ['a mode label may repeat the type', ['wayfinder:research', 'wayfinder:afk'], 'research', 'AFK'],
    ['labels are read whatever their case', ['Wayfinder:Task', 'WAYFINDER:HITL'], 'task', 'HITL'],
    ['other labels are ignored', ['bug', 'wayfinder:task', 'ready-for-agent'], 'task', 'unknown'],
  ]

  for (const [name, labels, type, mode] of MODES) {
    test(name, async () => {
      const ticket = await ticketOf(4, () => ({ labels: labelled(...labels) }))

      expect({ type: ticket.type, mode: ticket.mode, errors: ticket.errors }).toEqual({
        type,
        mode,
        errors: [],
      })
    })
  }

  const BROKEN: [string, string[], string[]][] = [
    ['no type label', ['bug'], [GITHUB_RULES.typeRequired]],
    ['an unknown type', ['wayfinder:spike'], [GITHUB_RULES.typeRequired]],
    ['two type labels', ['wayfinder:task', 'wayfinder:research'], [GITHUB_RULES.typeOnce]],
    [
      'both mode labels',
      ['wayfinder:task', 'wayfinder:hitl', 'wayfinder:afk'],
      [GITHUB_RULES.modeOnce],
    ],
    ['a grilling labelled afk', ['wayfinder:grilling', 'wayfinder:afk'], [GITHUB_RULES.modeAgrees]],
    ['a research labelled hitl', ['wayfinder:research', 'wayfinder:hitl'], [GITHUB_RULES.modeAgrees]],
  ]

  for (const [name, labels, rules] of BROKEN) {
    test(`${name} is an error of the ticket`, async () => {
      const ticket = await ticketOf(4, () => ({ labels: labelled(...labels) }))

      expect(ticket.errors).toEqual(rules.map(rule => ({ file: urlOf(4), rule })))
      expect({ number: ticket.number, title: ticket.title }).toEqual({
        number: 4,
        title: 'Tâche C',
      })
    })
  }

  test('labels GitHub did not all return are an error, not a guess', async () => {
    const ticket = await ticketOf(4, node => ({
      labels: { totalCount: 101, nodes: node.labels.nodes },
    }))

    expect(rulesOf(ticket)).toEqual([GITHUB_RULES.labelsRead])
  })
})

describe('translating the claim of a ticket', () => {
  test('a ticket nobody is assigned to is not claimed', async () => {
    expect((await ticketOf(4, () => ({ assignees: assignedTo() }))).claimant).toBeNull()
  })

  test('several assignees are joined by a comma', async () => {
    const ticket = await ticketOf(4, () => ({ assignees: assignedTo('pgoergler', 'octocat') }))

    expect(ticket.claimant).toBe('pgoergler, octocat')
  })

  test('assignees GitHub did not all return are counted', async () => {
    const ticket = await ticketOf(4, () => ({
      assignees: { totalCount: 3, nodes: [{ login: 'pgoergler' }] },
    }))

    expect(ticket.claimant).toBe('pgoergler, +2')
  })
})

describe('translating the blockers of a ticket', () => {
  test('a closed blocker stays in the list, and no longer blocks', async () => {
    const map = await readMap(withTicket(3, () => ({ assignees: assignedTo() })))
    const [, grilling] = map.tickets
    if (grilling === undefined) throw new Error('no ticket 3')

    expect(grilling.blockers).toEqual([{ kind: 'ticket', ticketId: urlOf(2) }])
    expect(ticketState(grilling, map)).toEqual({ kind: 'ready' })
    expect(frontier(map).map(ticket => ticket.number)).toEqual([3])
  })

  test('an open blocker outside the map is an external blocker, by its title', async () => {
    const elsewhere = { number: 9, title: 'Ailleurs', url: urlOf(9), state: 'OPEN' as const }
    const map = await readMap(withTicket(4, () => ({ blockedBy: blockedBy(elsewhere) })))
    const task = map.tickets[2]
    if (task === undefined) throw new Error('no ticket 4')

    expect(task.blockers).toEqual([
      { kind: 'external', label: 'Ailleurs', url: urlOf(9), state: 'open' },
    ])
    expect(ticketState(task, map)?.kind).toBe('blocked')
  })

  test('a closed blocker outside the map no longer blocks', async () => {
    const elsewhere = { number: 9, title: 'Ailleurs', url: urlOf(9), state: 'CLOSED' as const }
    const map = await readMap(withTicket(4, () => ({ blockedBy: blockedBy(elsewhere) })))
    const task = map.tickets[2]
    if (task === undefined) throw new Error('no ticket 4')

    expect(task.blockers).toEqual([
      { kind: 'external', label: 'Ailleurs', url: urlOf(9), state: 'closed' },
    ])
    expect(ticketState(task, map)).toEqual({ kind: 'ready' })
  })

  test('blockers GitHub did not all return are an error: the ticket has no state', async () => {
    const map = await readMap(
      withTicket(4, () => ({ blockedBy: { totalCount: 101, nodes: [] } })),
    )
    const task = map.tickets[2]
    if (task === undefined) throw new Error('no ticket 4')

    expect(rulesOf(task)).toEqual([GITHUB_RULES.blockersRead])
    expect(ticketState(task, map)).toBeNull()
  })
})

describe('a map that cannot be read', () => {
  test('an issue that lost its map label is no longer a map', async () => {
    const result = await trackerOver(
      probeGh({ map: () => mapAnswer({ ...PROBE_MAP, labels: labelled('bug') }) }),
    ).readMap(REF)

    expect(result).toEqual({
      kind: 'unreachable',
      message: `${PROBE_MAP_URL} is no longer a wayfinder map: it has no \`wayfinder:map\` label.`,
    })
  })

  test('a reference that is not an issue number is refused without asking GitHub', async () => {
    const gh = probeGh()
    const result = await trackerOver(gh).readMap({ ...REF, id: '.scratch/probe/MAP.md' })

    expect(result).toEqual({
      kind: 'unreachable',
      message: '.scratch/probe/MAP.md is not the number of a GitHub issue.',
    })
    expect(gh.calls).toEqual([])
  })
})
