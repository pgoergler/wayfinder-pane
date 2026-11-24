import { describe, expect, test } from 'claude-code/testing'
import type { MapRef, TrackerFailure } from '../hooks/domain/model'
import { RATE_LIMIT_DEFAULT_WAIT_MS } from '../hooks/github/gh'
import { createGitHubTracker } from '../hooks/github/tracker'
import {
  answered,
  badCredentials,
  clock,
  exited,
  fakeGh,
  GH_MISSING_MESSAGE,
  ghMissing,
  ghRejecting,
  mapAnswer,
  NOT_LOGGED_IN_MESSAGE,
  notLoggedIn,
  notModified,
  rateLimited,
  ROOT,
  type FakeGh,
} from './fake-gh'
import { PROBE_MAP_URL } from './fixtures/github-probe'

const REF: MapRef = { id: '1', title: 'Carte — sonde', location: PROBE_MAP_URL }
const NOW = 1_795_600_000_000
const RATE_LIMIT_MESSAGE = 'gh: API rate limit exceeded for user ID 1458015. (HTTP 403)'

const FAILURES: [string, () => FakeGh, TrackerFailure][] = [
  [
    'gh without authentication exits with code 4',
    () => fakeGh(notLoggedIn),
    { kind: 'not-authenticated', message: NOT_LOGGED_IN_MESSAGE },
  ],
  [
    'a token GitHub rejects',
    () => fakeGh(badCredentials),
    { kind: 'not-authenticated', message: 'gh: Bad credentials (HTTP 401)' },
  ],
  [
    'gh is not on the PATH: the run is rejected',
    ghMissing,
    { kind: 'tool-missing', message: GH_MISSING_MESSAGE },
  ],
  [
    'ASSUMED FORM — a rate limit that names its reset in epoch seconds',
    () => fakeGh(() => rateLimited({ 'X-Ratelimit-Reset': String(NOW / 1000 + 900) })),
    { kind: 'rate-limited', message: RATE_LIMIT_MESSAGE, resetAt: NOW + 900_000 },
  ],
  [
    'ASSUMED FORM — a secondary rate limit that names the seconds to wait',
    () =>
      fakeGh(() =>
        rateLimited({ 'Retry-After': '30', 'X-Ratelimit-Reset': String(NOW / 1000 + 900) }),
      ),
    { kind: 'rate-limited', message: RATE_LIMIT_MESSAGE, resetAt: NOW + 30_000 },
  ],
  [
    'ASSUMED FORM — a rate limit that names no time waits a default',
    () => fakeGh(() => rateLimited()),
    {
      kind: 'rate-limited',
      message: RATE_LIMIT_MESSAGE,
      resetAt: NOW + RATE_LIMIT_DEFAULT_WAIT_MS,
    },
  ],
  [
    'ASSUMED FORM — a rate limit GraphQL reports without an HTTP status',
    () => fakeGh(() => exited(1, 'gh: API rate limit already exceeded for user ID 1458015.\n')),
    {
      kind: 'rate-limited',
      message: 'gh: API rate limit already exceeded for user ID 1458015.',
      resetAt: NOW + RATE_LIMIT_DEFAULT_WAIT_MS,
    },
  ],
  [
    'an unknown exit code keeps its raw message',
    () => fakeGh(() => exited(7, 'gh: something new happened\n')),
    { kind: 'unreachable', message: 'gh: something new happened' },
  ],
  [
    'an error GraphQL reports',
    () => fakeGh(() => exited(1, 'gh: Could not resolve to an Issue with the number of 1.\n')),
    { kind: 'unreachable', message: 'gh: Could not resolve to an Issue with the number of 1.' },
  ],
  [
    'a failure that says nothing is named by its exit code',
    () => fakeGh(() => exited(2, '')),
    { kind: 'unreachable', message: 'gh exited with code 2' },
  ],
  [
    'a run rejected for another reason than a missing gh',
    () => ghRejecting('wayfinder-pane: $.process.run(gh) timed out after 30000 ms'),
    { kind: 'unreachable', message: 'wayfinder-pane: $.process.run(gh) timed out after 30000 ms' },
  ],
  [
    'a 304 nothing asked for',
    () => fakeGh(() => notModified()),
    { kind: 'unreachable', message: 'gh: HTTP 304' },
  ],
  [
    'an answer without data',
    () => fakeGh(() => answered({ errors: [] })),
    { kind: 'unreachable', message: 'gh answered without `data`.' },
  ],
]

describe('a failure of access to GitHub', () => {
  for (const [name, gh, failure] of FAILURES) {
    test(`listMaps — ${name}`, async () => {
      const tracker = createGitHubTracker({ run: gh().run, root: ROOT, now: clock(NOW).now })

      expect(await tracker.listMaps()).toEqual(failure)
    })

    test(`readMap — ${name}`, async () => {
      const tracker = createGitHubTracker({ run: gh().run, root: ROOT, now: clock(NOW).now })

      expect(await tracker.readMap(REF)).toEqual(failure)
    })
  }

  test('an answer that is not JSON is unreachable', async () => {
    const tracker = createGitHubTracker({
      run: fakeGh(() => ({ exitCode: 0, stdout: 'HTTP/2.0 200 OK\n\r\n<html>', stderr: '' })).run,
      root: ROOT,
      now: clock(NOW).now,
    })
    const result = await tracker.listMaps()

    expect(result).toMatchObject({ kind: 'unreachable' })
    expect((result as TrackerFailure).message.startsWith('gh answered what is not JSON: ')).toBe(
      true,
    )
  })

  test('an issue GitHub does not find is unreachable', async () => {
    const tracker = createGitHubTracker({
      run: fakeGh(call => (call.argv[3] === 'graphql' ? mapAnswer(null) : answered([]))).run,
      root: ROOT,
      now: clock(NOW).now,
    })

    expect(await tracker.readMap(REF)).toEqual({
      kind: 'unreachable',
      message: 'GitHub has no issue #1 in this repository.',
    })
  })

  test('without a session folder, gh runs in the working directory', async () => {
    const gh = fakeGh(notLoggedIn)
    await createGitHubTracker({ run: gh.run, root: '', now: clock(NOW).now }).listMaps()

    expect(gh.calls[0]?.cwd).toBeUndefined()
  })
})
