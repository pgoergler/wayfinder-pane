import { describe, expect, test } from 'claude-code/testing'
import { isTrackerFailure, type MapRef } from '../hooks/domain/model'
import { FULL_READ_EVERY_MS, createGitHubTracker } from '../hooks/github/tracker'
import {
  clock,
  headerOf,
  isMapRead,
  isPoll,
  mapAnswer,
  notFound,
  notModified,
  pollAnswer,
  probeGh,
  ROOT,
  type FakeGh,
  type GhCall,
} from './fake-gh'
import {
  assignedTo,
  PROBE_ETAG,
  PROBE_MAP,
  PROBE_MAP_URL,
  withTicket,
} from './fixtures/github-probe'

const REF: MapRef = { id: '1', title: 'Carte — sonde', location: PROBE_MAP_URL }
const POLL = 'repos/{owner}/{repo}/issues/1/sub_issues?per_page=100'
const NEXT_ETAG = 'W/"next"'

/** `gh` as GitHub answers a conditional request: `304` while the `ETag` is current. */
const conditional = (current: () => string) => (call: GhCall) =>
  headerOf(call, 'If-None-Match') === current() ? notModified(current()) : pollAnswer(current())

const setup = (gh: FakeGh) => {
  const time = clock()
  const tracker = createGitHubTracker({ run: gh.run, root: ROOT, now: time.now })

  return {
    time,
    tracker,
    read: async () => {
      const result = await tracker.readMap(REF)
      if (isTrackerFailure(result)) throw new Error(`unexpected failure: ${result.message}`)

      return result
    },
    kinds: () => gh.calls.map(call => (isPoll(call) ? 'poll' : isMapRead(call) ? 'map' : 'maps')),
  }
}

describe('re-reading a map on GitHub by the ETag of its tickets', () => {
  test('the first read asks the ETag, then the map', async () => {
    const gh = probeGh()
    const { read, kinds } = setup(gh)
    await read()

    expect(kinds()).toEqual(['poll', 'map'])
    expect(gh.calls[0]).toEqual({ argv: ['gh', 'api', '-i', POLL], cwd: ROOT })
  })

  test('a re-read sends the ETag back as it came, and a 304 means nothing changed', async () => {
    const gh = probeGh({ poll: conditional(() => PROBE_ETAG) })
    const { read, kinds } = setup(gh)
    const first = await read()
    const second = await read()

    expect(second).toBe(first)
    expect(kinds()).toEqual(['poll', 'map', 'poll'])
    expect(gh.calls[2]?.argv).toEqual([
      'gh',
      'api',
      '-i',
      POLL,
      '-H',
      `If-None-Match: ${PROBE_ETAG}`,
    ])
  })

  test('an ETag that moved has the map read again, and is the one sent next', async () => {
    let etag = PROBE_ETAG
    let issue = PROBE_MAP
    const gh = probeGh({ poll: conditional(() => etag), map: () => mapAnswer(issue) })
    const { read, kinds } = setup(gh)
    await read()

    etag = NEXT_ETAG
    issue = withTicket(4, () => ({ assignees: assignedTo('octocat') }))
    const changed = await read()
    await read()

    expect(changed.tickets[2]?.claimant).toBe('octocat')
    expect(kinds()).toEqual(['poll', 'map', 'poll', 'map', 'poll'])
    expect(headerOf(gh.calls[4] as GhCall, 'If-None-Match')).toBe(NEXT_ETAG)
  })

  test('past five minutes the map is read in full, whatever the ETag says', async () => {
    const gh = probeGh({ poll: conditional(() => PROBE_ETAG) })
    const { read, kinds, time } = setup(gh)
    await read()

    time.advance(FULL_READ_EVERY_MS - 1)
    await read()
    expect(kinds()).toEqual(['poll', 'map', 'poll'])

    time.advance(1)
    await read()
    expect(kinds()).toEqual(['poll', 'map', 'poll', 'poll', 'map'])
    expect(headerOf(gh.calls[3] as GhCall, 'If-None-Match')).toBeUndefined()

    await read()
    expect(kinds()).toEqual(['poll', 'map', 'poll', 'poll', 'map', 'poll'])
  })

  test('forget() has the next read ask GitHub for the whole map', async () => {
    const gh = probeGh({ poll: conditional(() => PROBE_ETAG) })
    const { read, kinds, tracker } = setup(gh)
    await read()

    tracker.forget()
    await read()

    expect(kinds()).toEqual(['poll', 'map', 'poll', 'map'])
    expect(headerOf(gh.calls[2] as GhCall, 'If-None-Match')).toBeUndefined()
  })

  test('a poll that fails is a failure, and the map kept is not lost', async () => {
    let isDown = false
    const gh = probeGh({
      poll: call => (isDown ? notFound() : conditional(() => PROBE_ETAG)(call)),
    })
    const { read, kinds, tracker } = setup(gh)
    const first = await read()

    isDown = true
    expect(await tracker.readMap(REF)).toEqual({
      kind: 'unreachable',
      message: 'gh: Not Found (HTTP 404)',
    })

    isDown = false
    expect(await read()).toBe(first)
    expect(kinds()).toEqual(['poll', 'map', 'poll', 'poll'])
  })

  test('a listing without an ETag has every read go to the map', async () => {
    const gh = probeGh({
      poll: () => ({ ...pollAnswer(), stdout: 'HTTP/2.0 200 OK\n\r\n[]' }),
    })
    const { read, kinds } = setup(gh)
    await read()
    await read()

    expect(kinds()).toEqual(['poll', 'map', 'poll', 'map'])
    expect(headerOf(gh.calls[2] as GhCall, 'If-None-Match')).toBeUndefined()
  })

  test('a map longer than the page the ETag covers is never trusted on it', async () => {
    const [ticket] = PROBE_MAP.subIssues.nodes
    if (ticket === undefined) throw new Error('the probe map has tickets')
    const long = {
      ...PROBE_MAP,
      subIssues: {
        ...PROBE_MAP.subIssues,
        totalCount: 101,
        nodes: Array.from({ length: 101 }, (_, index) => ({
          ...ticket,
          number: index + 2,
          url: `${PROBE_MAP_URL}/../${index + 2}`,
        })),
      },
    }
    const gh = probeGh({ poll: conditional(() => PROBE_ETAG), map: () => mapAnswer(long) })
    const { read, kinds } = setup(gh)
    await read()
    await read()

    expect(kinds()).toEqual(['poll', 'map', 'map'])
  })

  test('each map keeps its own ETag', async () => {
    const gh = probeGh({ poll: conditional(() => PROBE_ETAG) })
    const { tracker, kinds } = setup(gh)
    await tracker.readMap(REF)
    await tracker.readMap({ ...REF, id: '7' })

    expect(kinds()).toEqual(['poll', 'map', 'poll', 'map'])
    expect(headerOf(gh.calls[2] as GhCall, 'If-None-Match')).toBeUndefined()
  })
})
