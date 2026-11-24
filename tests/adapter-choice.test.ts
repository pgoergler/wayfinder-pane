import { describe, expect, test } from 'claude-code/testing'
import { chooseAdapter, type AdapterChoice } from '../hooks/domain/adapter-choice'
import { isTrackerFailure } from '../hooks/domain/model'
import { map } from './builders'

describe('chooseAdapter', () => {
  const cases: [string, string | null, AdapterChoice][] = [
    ['no document: local markdown', null, { kind: 'local-markdown' }],
    [
      'Local Markdown',
      '# Issue tracker: Local Markdown\n\nIssues live under `.scratch/`.\n',
      { kind: 'local-markdown' },
    ],
    ['GitHub', '# Issue tracker: GitHub\n\nIssues live on GitHub.\n', { kind: 'github' }],
    [
      'case, spacing and line endings are tolerated',
      '\r\n#  issue tracker:   github  \r\n\r\ntext\r\n',
      { kind: 'github' },
    ],
    [
      'another tracker: unrecognized, named',
      '# Issue tracker: GitLab\n',
      { kind: 'unrecognized', declared: 'GitLab' },
    ],
    [
      'a title of another form: unrecognized, quoted whole',
      '# How we track issues\n\n# Issue tracker: GitHub\n',
      { kind: 'unrecognized', declared: 'How we track issues' },
    ],
    [
      'no title: unrecognized, nothing declared',
      'Issues live on GitHub.\n\n## Issue tracker: GitHub\n',
      { kind: 'unrecognized', declared: null },
    ],
    ['empty document: unrecognized', '', { kind: 'unrecognized', declared: null }],
  ]

  for (const [name, document, expected] of cases) {
    test(name, () => {
      expect(chooseAdapter(document)).toEqual(expected)
    })
  }
})

describe('isTrackerFailure', () => {
  test('tells a failure from what the port reads', () => {
    expect(isTrackerFailure({ kind: 'not-authenticated', message: 'gh auth login' })).toBe(true)
    expect(
      isTrackerFailure({ kind: 'rate-limited', message: 'API rate limit exceeded', resetAt: 1 }),
    ).toBe(true)
    expect(isTrackerFailure(map([]))).toBe(false)
    expect(isTrackerFailure([])).toBe(false)
  })
})
