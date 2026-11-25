import { describe, expect, test } from 'claude-code/testing'
import type { TrackerFailure } from '../hooks/domain/model'
import { dueRead, isWaiting, periodOf, resumesAt, RHYTHMS, TICK_MS } from '../hooks/pane/rhythm'
import type { PaneView } from '../hooks/pane/view'
import { clockTime, resumption } from '../hooks/pane/wording'

const NOW = 1_795_600_000_000
const UNREACHABLE: TrackerFailure = { kind: 'unreachable', message: 'no answer' }
const LIMITED: TrackerFailure = { kind: 'rate-limited', message: 'slow down', resetAt: NOW + 60_000 }

const map = (stale: TrackerFailure | null = null): PaneView => ({
  kind: 'map',
  tracker: 'local-markdown',
  summaries: [],
  map: {
    ref: { id: 'MAP.md', title: 'Map', location: '.' },
    tickets: [],
    notYetSpecified: '',
    outOfScope: '',
    errors: [],
  },
  documents: [],
  readAt: NOW,
  stale,
})

const ago = (readMs: number, listedMs = readMs) => ({ readAt: NOW - readMs, listedAt: NOW - listedMs })

describe('the rhythm of the timer', () => {
  test('every rhythm is a multiple of the tick', () => {
    for (const rhythm of Object.values(RHYTHMS)) {
      expect(rhythm.pollMs % TICK_MS).toBe(0)
      expect(rhythm.discoveryMs % TICK_MS).toBe(0)
    }
  })

  test('a local map is polled every 5 s, its maps listed every 60 s', () => {
    expect(dueRead(map(), 'local-markdown', ago(0), NOW)).toBe(null)
    expect(dueRead(map(), 'local-markdown', ago(5_000, 5_000), NOW)).toBe('poll')
    expect(dueRead(map(), 'local-markdown', ago(5_000, 55_000), NOW)).toBe('poll')
    expect(dueRead(map(), 'local-markdown', ago(5_000, 60_000), NOW)).toBe('full')
  })

  test('a GitHub map is polled every 30 s, its maps listed every 5 min', () => {
    expect(dueRead(map(), 'github', ago(25_000), NOW)).toBe(null)
    expect(dueRead(map(), 'github', ago(30_000), NOW)).toBe('poll')
    expect(dueRead(map(), 'github', ago(30_000, 300_000), NOW)).toBe('full')
  })

  test('a tick that comes a little early still reads', () => {
    expect(dueRead(map(), 'local-markdown', ago(4_990), NOW)).toBe('poll')
  })

  test('without a map the maps are looked for at the rhythm of discovery', () => {
    expect(dueRead({ kind: 'no-map' }, 'local-markdown', ago(55_000), NOW)).toBe(null)
    expect(dueRead({ kind: 'no-map' }, 'local-markdown', ago(60_000), NOW)).toBe('full')
    expect(dueRead({ kind: 'no-map' }, 'github', ago(300_000), NOW)).toBe('full')
  })

  test('a failure is tried again in full at the rhythm of the poll', () => {
    const failure: PaneView = { kind: 'failure', failure: UNREACHABLE }

    expect(dueRead(failure, 'github', ago(25_000), NOW)).toBe(null)
    expect(dueRead(failure, 'github', ago(30_000), NOW)).toBe('full')
    expect(dueRead(map(UNREACHABLE), 'local-markdown', ago(5_000), NOW)).toBe('full')
  })

  test('an unknown tracker is read again as a local file is', () => {
    const unrecognized: PaneView = { kind: 'unrecognized', declared: 'GitLab' }

    expect(dueRead(unrecognized, 'github', ago(5_000), NOW)).toBe('full')
  })

  test('a rate limit is waited for, then read again', () => {
    const limited: PaneView = { kind: 'failure', failure: LIMITED }

    expect(resumesAt(limited)).toBe(NOW + 60_000)
    expect(resumesAt(map(LIMITED))).toBe(NOW + 60_000)
    expect(resumesAt(map(UNREACHABLE))).toBe(null)
    expect(isWaiting(limited, NOW)).toBe(true)
    expect(periodOf(limited, 'github', NOW)).toBe(null)
    expect(dueRead(map(LIMITED), 'github', ago(600_000), NOW)).toBe(null)
    expect(dueRead(map(LIMITED), 'github', ago(30_000), NOW + 60_000)).toBe('full')
  })
})

describe('the times the pane writes', () => {
  test('a time of day is written to the second, on the clock of the machine', () => {
    expect(clockTime(new Date(2026, 10, 25, 14, 2, 11).getTime())).toBe('14:02:11')
    expect(clockTime(new Date(2026, 10, 25, 7, 5, 9).getTime())).toBe('07:05:09')
  })

  test('a rate limit says when reading resumes, and in how long', () => {
    const now = new Date(2026, 10, 25, 14, 20, 30).getTime()

    expect(resumption(new Date(2026, 10, 25, 14, 32, 0).getTime(), now)).toBe(
      'Reading resumes at 14:32, in 12 min.',
    )
    expect(resumption(now + 20_000, now)).toBe('Reading resumes at 14:20, in 1 min.')
  })
})
