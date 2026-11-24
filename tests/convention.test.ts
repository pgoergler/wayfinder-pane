import type { CoreEngineInterface } from 'claude-code'
import { describe, expect, test } from 'claude-code/testing'
import { isTrackerFailure } from '../hooks/domain/model'
import { frontier } from '../hooks/domain/ticket-state'
import {
  WAYFINDING_OPERATIONS,
  WAYFINDING_OPERATIONS_HEADING,
} from '../hooks/local-markdown/convention'
import { NEVER_WALKED, RULES } from '../hooks/local-markdown/rules'
import {
  createLocalMarkdownTracker,
  type LocalFiles,
  type RunProcess,
} from '../hooks/local-markdown/tracker'
import { fakeFs, noGitRepository, ROOT } from './fake-fs'

describe('the Wayfinding operations section', () => {
  test('is a section of the tracker document', () => {
    expect(WAYFINDING_OPERATIONS.startsWith(`${WAYFINDING_OPERATIONS_HEADING}\n`)).toBe(true)
    expect(WAYFINDING_OPERATIONS.includes('undefined')).toBe(false)
  })

  for (const [name, rule] of Object.entries(RULES)) {
    test(`states the rule ${name} as the adapter reports it`, () => {
      expect(WAYFINDING_OPERATIONS.includes(rule)).toBe(true)
    })
  }

  for (const folder of NEVER_WALKED) {
    test(`names ${folder} among the folders never walked`, () => {
      expect(WAYFINDING_OPERATIONS.includes(`\`${folder}\``)).toBe(true)
    })
  }

  test('shows a ticket that the adapter reads without an error', async () => {
    const [, example = ''] = /```markdown\n([\s\S]*?)```/.exec(WAYFINDING_OPERATIONS) ?? []
    const ticket = (number: string) =>
      `# ${number} — Before\n\nType: wayfinder:task\nStatus: closed\nBloqué par: —\n`
    const tracker = createLocalMarkdownTracker({
      fs: fakeFs({
        'plan/map.md': '# Plan\n\nLabel: wayfinder:map\n\n## Not yet specified\n\n## Out of scope\n',
        'plan/issues/03-before.md': ticket('03'),
        'plan/issues/05-before.md': ticket('05'),
        'plan/issues/07-example.md': example,
      }),
      run: noGitRepository().run,
      root: ROOT,
    })

    const map = await tracker.readMap({ id: 'plan/map.md', title: 'Plan', location: 'plan' })
    if (isTrackerFailure(map)) throw new Error(map.message)

    expect(map.tickets.flatMap(found => found.errors)).toEqual([])
    expect(frontier(map).map(found => found.title)).toEqual(['<title>'])
  })
})

/**
 * Checked by the type-check alone: the real `$.fs` and `$.process.run` of a
 * hook are what the adapter takes as its dependencies.
 */
export const engineDependencies = (
  $: Pick<CoreEngineInterface, 'fs' | 'process'>,
): { fs: LocalFiles; run: RunProcess } => ({ fs: $.fs, run: $.process.run })
