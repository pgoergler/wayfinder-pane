import { describe, expect, test } from 'claude-code/testing'
import { isTrackerFailure, type MapSummary } from '../hooks/domain/model'
import { createLocalMarkdownTracker } from '../hooks/local-markdown/tracker'
import {
  fakeFs,
  gitFailing,
  gitListing,
  gitMissing,
  noGitRepository,
  ROOT,
  type FakeGit,
  type Tree,
} from './fake-fs'
import { CONTRACT_MAP, CONTRACT_TREE } from './fixtures/contract-map'

const MAP = '# A map\n\nLabel: `wayfinder:map`\n\n## Not yet specified\n\n## Out of scope\n'

const listMaps = async (tree: Tree, git: FakeGit = noGitRepository()) =>
  createLocalMarkdownTracker({ fs: fakeFs(tree), run: git.run, root: ROOT }).listMaps()

const summaries = async (tree: Tree, git?: FakeGit): Promise<MapSummary[]> => {
  const result = await listMaps(tree, git)
  if (isTrackerFailure(result)) throw new Error(`unexpected failure: ${result.message}`)

  return result
}

const locations = async (tree: Tree, git?: FakeGit): Promise<string[]> =>
  (await summaries(tree, git)).map(summary => summary.ref.location)

describe('finding the maps outside a git repository', () => {
  test('a folder without a map lists nothing', async () => {
    expect(await summaries({ 'README.md': '# Hello\n' })).toEqual([])
  })

  test('a map is summarized with its reference', async () => {
    expect(await summaries(CONTRACT_TREE)).toEqual([
      {
        ref: { id: CONTRACT_MAP, title: 'Carte — sonde', location: '.scratch/probe' },
        open: 3,
        claimed: 1,
        ready: 0,
        hasFog: false,
      },
    ])
  })

  test('maps are found in the whole folder, in the order of their paths', async () => {
    expect(
      await locations({
        'plans/b/map.md': MAP,
        '.scratch/a/MAP.md': MAP,
        'map.md': MAP,
        'docs/deep/er/Map.MD': MAP,
      }),
    ).toEqual(['.', '.scratch/a', 'docs/deep/er', 'plans/b'])
  })

  test('a map.md without the label line is ignored in silence', async () => {
    expect(
      await locations({
        'a/map.md': '# A site map\n\nNothing of a wayfinder.\n',
        'b/map.md': MAP,
      }),
    ).toEqual(['b'])
  })

  test('the label is read whatever its case, with or without backticks', async () => {
    expect(
      await locations({
        'a/map.md': '# A\n\nLABEL: Wayfinder:Map\n',
        'b/map.md': '# B\n\nlabel : `wayfinder:map`\n',
      }),
    ).toEqual(['a', 'b'])
  })

  test('a label line below the first section is not the label of the map', async () => {
    expect(
      await locations({ 'a/map.md': '# A\n\n## Notes\n\nLabel: wayfinder:map\n' }),
    ).toEqual([])
  })

  const neverWalked = [
    '.git',
    'node_modules',
    'vendor',
    'target',
    '.venv',
    '__pycache__',
    '.claude/worktrees',
  ]
  for (const folder of neverWalked) {
    test(`${folder} is never walked, at any depth`, async () => {
      const fs = fakeFs({
        [`${folder}/x/map.md`]: MAP,
        [`deep/${folder}/map.md`]: MAP,
        'kept/map.md': MAP,
      })
      const tracker = createLocalMarkdownTracker({
        fs,
        run: noGitRepository().run,
        root: ROOT,
      })

      const result = await tracker.listMaps()

      expect(isTrackerFailure(result) ? [] : result.map(s => s.ref.location)).toEqual([
        'kept',
      ])
      expect(fs.lists.filter(path => path.includes(`/${folder}`))).toEqual([])
    })
  }

  test('dist, build, hidden folders and the rest of .claude are walked', async () => {
    expect(
      await locations({
        'dist/map.md': MAP,
        'build/map.md': MAP,
        '.hidden/map.md': MAP,
        '.claude/plans/map.md': MAP,
        'worktrees/map.md': MAP,
      }),
    ).toEqual(['.claude/plans', '.hidden', 'build', 'dist', 'worktrees'])
  })

  test('without git on the PATH, the folder is walked the same', async () => {
    expect(await locations({ 'a/map.md': MAP }, gitMissing())).toEqual(['a'])
  })
})

describe('finding the maps in a git repository', () => {
  test('git is asked for every map file, those it ignores too, from the root', async () => {
    const git = gitListing('a/map.md')

    await summaries({ 'a/map.md': MAP }, git)

    expect(git.calls).toEqual([
      {
        argv: [
          'git',
          'ls-files',
          '-z',
          '--cached',
          '--others',
          '--',
          ':(icase,glob)**/map.md',
        ],
        cwd: ROOT,
      },
    ])
  })

  test('a map in a folder git ignores is a map of the folder', async () => {
    const tree = { 'a/map.md': MAP, '.scratch/b/MAP.md': MAP }

    expect(await locations(tree, gitListing('.scratch/b/MAP.md', 'a/map.md'))).toEqual([
      '.scratch/b',
      'a',
    ])
  })

  test('the folders never walked are left out of what git lists', async () => {
    const tree = {
      'a/MAP.md': MAP,
      'vendor/lib/map.md': MAP,
      '.claude/worktrees/w/a/map.md': MAP,
    }
    const git = gitListing('.claude/worktrees/w/a/map.md', 'a/MAP.md', 'vendor/lib/map.md')

    expect(await locations(tree, git)).toEqual(['a'])
  })

  test('a map that git still tracks but that is gone from the disk is left out', async () => {
    expect(await locations({ 'a/map.md': MAP }, gitListing('a/map.md', 'gone/map.md'))).toEqual(
      ['a'],
    )
  })

  test('a git that fails for another reason is a failure, with its exact message', async () => {
    const git = gitFailing(128, "fatal: detected dubious ownership in repository at '/repo'\n")

    expect(await listMaps({ 'a/map.md': MAP }, git)).toEqual({
      kind: 'unreachable',
      message: "fatal: detected dubious ownership in repository at '/repo'",
    })
  })
})
