import { describe, test } from 'claude-code/testing'
import { isTrackerFailure, type Tracker, type WayfinderMap } from '../hooks/domain/model'
import { createGitHubTracker } from '../hooks/github/tracker'
import { createLocalMarkdownTracker } from '../hooks/local-markdown/tracker'
import { expectContractScenario } from './contract'
import { fakeFs, noGitRepository, ROOT } from './fake-fs'
import { clock, probeGh } from './fake-gh'
import { CONTRACT_TREE } from './fixtures/contract-map'

/** The one map of the scenario, found and read through the port alone. */
const onlyMap = async (tracker: Tracker): Promise<WayfinderMap> => {
  const summaries = await tracker.listMaps()
  if (isTrackerFailure(summaries)) throw new Error(`unexpected failure: ${summaries.message}`)
  const [summary, ...others] = summaries
  if (summary === undefined || others.length > 0) throw new Error('the scenario holds one map')

  const map = await tracker.readMap(summary.ref)
  if (isTrackerFailure(map)) throw new Error(`unexpected failure: ${map.message}`)

  return map
}

describe('the contract of the tracker port', () => {
  test('the local markdown adapter renders the scenario', async () => {
    expectContractScenario(
      await onlyMap(
        createLocalMarkdownTracker({
          fs: fakeFs(CONTRACT_TREE),
          run: noGitRepository().run,
          root: ROOT,
        }),
      ),
    )
  })

  test('the GitHub adapter renders the same scenario', async () => {
    expectContractScenario(
      await onlyMap(createGitHubTracker({ run: probeGh().run, root: ROOT, now: clock().now })),
    )
  })
})
