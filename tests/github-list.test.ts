import { describe, expect, test } from 'claude-code/testing'
import { isTrackerFailure, type MapSummary } from '../hooks/domain/model'
import { MAPS_QUERY, type MapOutline, type TicketOutline } from '../hooks/github/queries'
import { createGitHubTracker } from '../hooks/github/tracker'
import {
  clock,
  fieldOf,
  isMapRead,
  mapsAnswer,
  probeGh,
  ROOT,
  type FakeGh,
} from './fake-gh'
import { PROBE_MAP_URL, PROBE_OUTLINE, urlOf } from './fixtures/github-probe'

const trackerOver = (gh: FakeGh) =>
  createGitHubTracker({ run: gh.run, root: ROOT, now: clock().now })

const listed = async (gh: FakeGh): Promise<MapSummary[]> => {
  const result = await trackerOver(gh).listMaps()
  if (isTrackerFailure(result)) throw new Error(`unexpected failure: ${result.message}`)

  return result
}

const summaries = (...outlines: MapOutline[]): Promise<MapSummary[]> =>
  listed(probeGh({ maps: () => mapsAnswer(outlines) }))

const outline = (
  number: number,
  overrides: Partial<Pick<TicketOutline, 'state'>> & { assigned?: number; blockedBy?: number } = {},
): TicketOutline => ({
  number,
  url: urlOf(number),
  state: overrides.state ?? 'OPEN',
  assignees: { totalCount: overrides.assigned ?? 0 },
  issueDependenciesSummary: { blockedBy: overrides.blockedBy ?? 0 },
})

const mapOf = (tickets: TicketOutline[], body = PROBE_OUTLINE.body): MapOutline => ({
  ...PROBE_OUTLINE,
  body,
  subIssues: { totalCount: tickets.length, nodes: tickets },
})

describe('listing the maps on GitHub', () => {
  test('the probe map is summarized as the local adapter summarizes it', async () => {
    expect(await summaries(PROBE_OUTLINE)).toEqual([
      {
        ref: { id: '1', title: 'Carte — sonde', location: PROBE_MAP_URL },
        open: 3,
        claimed: 1,
        ready: 0,
        hasFog: false,
      },
    ])
  })

  test('every map is asked by one light query, run in the session folder', async () => {
    const gh = probeGh()
    await listed(gh)

    expect(gh.calls).toEqual([
      {
        argv: [
          'gh',
          'api',
          '-i',
          'graphql',
          '-F',
          'owner={owner}',
          '-F',
          'repo={repo}',
          '-f',
          `query=${MAPS_QUERY}`,
        ],
        cwd: ROOT,
      },
    ])
  })

  test('a repository without a map lists nothing', async () => {
    expect(await summaries()).toEqual([])
  })

  test('maps are listed in the order GitHub gives: the oldest first', async () => {
    const result = await summaries(
      { ...PROBE_OUTLINE, number: 1, title: 'First' },
      { ...PROBE_OUTLINE, number: 7, title: 'Second', url: urlOf(7) },
    )

    expect(result.map(summary => summary.ref)).toEqual([
      { id: '1', title: 'First', location: PROBE_MAP_URL },
      { id: '7', title: 'Second', location: urlOf(7) },
    ])
  })

  const COUNTS: [string, TicketOutline[], Pick<MapSummary, 'open' | 'claimed' | 'ready'>][] = [
    ['no ticket', [], { open: 0, claimed: 0, ready: 0 }],
    ['a closed ticket', [outline(2, { state: 'CLOSED' })], { open: 0, claimed: 0, ready: 0 }],
    ['an open ticket nothing blocks is ready', [outline(2)], { open: 1, claimed: 0, ready: 1 }],
    ['an assigned ticket is claimed', [outline(2, { assigned: 2 })], { open: 1, claimed: 1, ready: 0 }],
    [
      'a ticket with an open blocker is neither',
      [outline(2, { blockedBy: 1 })],
      { open: 1, claimed: 0, ready: 0 },
    ],
    [
      'a claimed ticket is claimed even blocked',
      [outline(2, { assigned: 1, blockedBy: 2 })],
      { open: 1, claimed: 1, ready: 0 },
    ],
    [
      'a closed ticket still assigned is done',
      [outline(2, { state: 'CLOSED', assigned: 1 })],
      { open: 0, claimed: 0, ready: 0 },
    ],
  ]

  for (const [name, tickets, counts] of COUNTS) {
    test(`counting: ${name}`, async () => {
      const [summary] = await summaries(mapOf(tickets))

      expect(summary).toMatchObject(counts)
    })
  }

  test('the fog is read in the body of the map', async () => {
    const [summary] = await summaries(
      mapOf([], '## Not yet specified\n\n- Le nom.\n\n## Out of scope\n'),
    )

    expect(summary?.hasFog).toBe(true)
  })

  test('a fog that holds a comment only is no fog', async () => {
    const [summary] = await summaries(
      mapOf([], '## Not yet specified\n\n<!-- rien -->\n\n## Out of scope\n'),
    )

    expect(summary?.hasFog).toBe(false)
  })

  test('the maps of a second page are listed too', async () => {
    const cursors: (string | undefined)[] = []
    const gh = probeGh({
      maps: call => {
        const cursor = fieldOf(call, 'after')
        cursors.push(cursor)

        return cursor === undefined
          ? mapsAnswer([PROBE_OUTLINE], { hasNextPage: true, endCursor: 'page-2' })
          : mapsAnswer([{ ...PROBE_OUTLINE, number: 7, url: urlOf(7) }])
      },
    })

    expect((await listed(gh)).map(summary => summary.ref.id)).toEqual(['1', '7'])
    expect(cursors).toEqual([undefined, 'page-2'])
  })

  test('a map with more tickets than the light query holds is read in full', async () => {
    const gh = probeGh({
      maps: () =>
        mapsAnswer([{ ...PROBE_OUTLINE, subIssues: { totalCount: 104, nodes: [outline(2)] } }]),
    })

    // The full read answers the probe map: three open tickets, one claimed.
    expect(await listed(gh)).toMatchObject([{ open: 3, claimed: 1, ready: 0 }])
    expect(gh.calls.filter(isMapRead).map(call => fieldOf(call, 'map'))).toEqual(['1'])
  })
})
