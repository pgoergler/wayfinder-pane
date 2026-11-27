import { describe, expect, test } from 'claude-code/testing'
import { gitListing, type FakeGit, type Tree } from './fake-fs'
import {
  headerOf,
  isMapRead,
  isPoll,
  notModified,
  pollAnswer,
  probeGh,
  rateLimited,
  type FakeGh,
  type GhAnswer,
  type GhCall,
} from './fake-gh'
import { CONTRACT_ISSUES, CONTRACT_MAP, CONTRACT_TREE } from './fixtures/contract-map'
import { PROBE_ETAG } from './fixtures/github-probe'
import { attachSurface, completeTurn, PANE, repository, runCommand, startSession } from './pane-kit'

const OPENED = [{ id: 'maps', title: 'Wayfinder' }]

const DONE_MAP = '.scratch/done/MAP.md'
const DONE_TICKET = '.scratch/done/issues/01-fait.md'
const DONE_TREE: Tree = {
  [DONE_MAP]: '# Carte — finie\n\nLabel: `wayfinder:map`\n\n## Not yet specified\n\n## Out of scope\n',
  [DONE_TICKET]: '# 01 — Fait\n\nType: `wayfinder:research`\nStatus: closed\nBloqué par: —\n',
}
const TWO_MAPS: Tree = { ...CONTRACT_TREE, ...DONE_TREE }

const OPEN_TICKET = '# 01 — Fait\n\nType: `wayfinder:research`\nStatus: open\nBloqué par: —\n'
const CLOSED_03 = '# 03 — Grilling B\n\nType: `wayfinder:grilling`\nStatus: closed\nBloqué par: 02\n'

type Ui = {
  find(query: { type: string; text?: string; key?: string }): Promise<{ text?: string; props: Record<string, unknown> } | undefined>
  findAll(query: { type: string }): Promise<{ key?: string; props: Record<string, unknown> }[]>
}

const alts = async (ui: Ui) => (await ui.findAll({ type: 'Svg' })).map(svg => String(svg.props.alt))
const options = async (ui: Ui) =>
  ((await ui.find({ type: 'Select', key: 'map' }))?.props.options as { label: string }[]).map(
    option => option.label,
  )
const ring = async (ui: Ui) =>
  (await ui.findAll({ type: 'Svg' })).find(svg => svg.props.alt === 'time to the next read')
const buttons = async (ui: Ui) => (await ui.findAll({ type: 'Button' })).map(button => button.key)

/** A `git` a test breaks and mends: it answers as `current` does. */
const switchableGit = (first: FakeGit) => {
  const git = { current: first, calls: first.calls, run: first.run }
  git.run = (argv, init) => git.current.run(argv, init)

  return git
}

const failingGit = (): FakeGit => ({
  calls: [],
  run: async () => ({ exitCode: 128, stdout: '', stderr: 'fatal: detected dubious ownership\n' }),
})

describe('the timer reads a local tracker again', () => {
  test('after 5 s a change on disk is shown, nothing pressed', async ($, on) => {
    const { fs, clock } = repository(on, CONTRACT_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)
    expect(await alts(ui)).toContain('1 of 4 tickets done, 1 in progress')

    fs.write(`${CONTRACT_ISSUES}/03-grilling-b.md`, CLOSED_03)
    await clock.advance(4_000)
    expect(await alts(ui)).toContain('1 of 4 tickets done, 1 in progress')

    await clock.advance(1_000)
    expect(await alts(ui)).toContain('2 of 4 tickets done, 0 in progress')
    await ui.unmount()
  })

  test('the state of the other maps follows at 5 s, without listing the maps', async ($, on) => {
    const git = gitListing(CONTRACT_MAP, DONE_MAP)
    const { fs, clock } = repository(on, TWO_MAPS, { git })
    await startSession($)
    const ui = await $.ui.mount(PANE)
    expect(await options(ui)).toEqual(['Carte — finie — done', 'Carte — sonde — in progress'])
    expect(git.calls.length).toBe(1)

    fs.write(DONE_TICKET, OPEN_TICKET)
    await clock.advance(5_000)

    expect(await options(ui)).toEqual(['Carte — finie — ready', 'Carte — sonde — in progress'])
    expect(git.calls.length).toBe(1)
    await ui.unmount()
  })

  test('a new map joins the selector within 60 s, not before', async ($, on) => {
    const { fs, clock } = repository(on, CONTRACT_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    for (const [path, content] of Object.entries(DONE_TREE)) fs.write(path, content)
    await clock.advance(55_000)
    expect(await options(ui)).toEqual(['Carte — sonde — in progress'])

    await clock.advance(5_000)
    expect(await options(ui)).toEqual(['Carte — finie — done', 'Carte — sonde — in progress'])
    await ui.unmount()
  })

  test('a map on show that is gone gives way to another at the next poll', async ($, on) => {
    const { fs, clock } = repository(on, TWO_MAPS)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    for (const path of Object.keys(CONTRACT_TREE)) fs.remove(path)
    await clock.advance(5_000)

    expect(await options(ui)).toEqual(['Carte — finie — done'])
    expect(await ui.find({ type: 'Box', key: 'stale' })).toBeUndefined()
    await ui.unmount()
  })

  test('a map created during the session makes the pane appear', async ($, on) => {
    const { fs, opened, clock } = repository(on, { 'README.md': '# Nothing\n' })
    await startSession($)
    expect(opened).toEqual([])

    for (const [path, content] of Object.entries(DONE_TREE)) fs.write(path, content)
    await clock.advance(60_000)

    expect(opened).toEqual(OPENED)
  })

  test('the last map gone, the pane stays and reads "No map"', async ($, on) => {
    const { fs, clock } = repository(on, { ...DONE_TREE, 'README.md': '# Kept\n' })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    for (const path of Object.keys(DONE_TREE)) fs.remove(path)
    await clock.advance(5_000)

    expect(await ui.find({ type: 'Text', text: 'No map' })).toBeDefined()
    await ui.unmount()
  })
})

describe('when the timer reads nothing', () => {
  test('while no surface draws the pane; a surface that attaches catches up', async ($, on) => {
    const { fs, clock, surface } = repository(on, CONTRACT_TREE)
    surface.isAttached = false
    await startSession($)
    const read = fs.lists.length

    fs.write(`${CONTRACT_ISSUES}/03-grilling-b.md`, CLOSED_03)
    await clock.advance(120_000)
    expect(fs.lists.length).toBe(read)

    surface.isAttached = true
    await attachSurface($)
    const ui = await $.ui.mount(PANE)
    expect(await alts(ui)).toContain('2 of 4 tickets done, 0 in progress')
    await ui.unmount()
  })

  test('once the person closed the pane: no timer, no event, until asked for', async ($, on) => {
    const { fs, opened, clock } = repository(on, CONTRACT_TREE)
    let isClosed = true
    on('state.get', { key: 'isClosed' }, (_, e, next) =>
      isClosed ? { value: { value: true, version: 0 } } : next(e),
    )
    await startSession($)

    await clock.advance(120_000)
    await completeTurn($)
    await attachSurface($)
    expect(fs.lists).toEqual([])
    expect(opened).toEqual([])

    isClosed = false
    await runCommand($)
    const read = fs.lists.length
    await clock.advance(5_000)
    expect(fs.lists.length).toBeGreaterThan(read)
  })
})

describe('the events of the session read again', () => {
  test('the end of a turn of the session shows what the turn wrote', async ($, on) => {
    const { fs } = repository(on, CONTRACT_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    fs.write(`${CONTRACT_ISSUES}/03-grilling-b.md`, CLOSED_03)
    await completeTurn($)

    expect(await alts(ui)).toContain('2 of 4 tickets done, 0 in progress')
    await ui.unmount()
  })

  test('the end of a subagent turn reads nothing', async ($, on) => {
    const { fs } = repository(on, CONTRACT_TREE)
    await startSession($)
    const read = fs.lists.length

    await completeTurn($, 'agent-1')

    expect(fs.lists.length).toBe(read)
  })

  test('the end of a turn makes the pane appear where a map was just charted', async ($, on) => {
    const { fs, opened } = repository(on, { 'README.md': '# Nothing\n' })
    await startSession($)

    for (const [path, content] of Object.entries(DONE_TREE)) fs.write(path, content)
    await completeTurn($)

    expect(opened).toEqual(OPENED)
  })
})

describe('the loader', () => {
  test('a ring fills over the period of the poll, and starts again at each read', async ($, on) => {
    const { clock } = repository(on, CONTRACT_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    const first = await ring(ui)
    expect(String(first?.props.source)).toContain('dur="5s"')
    expect(first?.props.isInteractive).toBe(true)
    expect(await ui.find({ type: 'Text', text: 'live' })).toBeDefined()

    await clock.advance(5_000)
    const second = await ring(ui)
    expect(String(second?.props.source)).toContain('dur="5s"')
    expect(second?.props.source).not.toBe(first?.props.source)
    await ui.unmount()
  })

  test('without a map it turns at the rhythm the maps are looked for', async ($, on) => {
    repository(on, { 'README.md': '# Nothing\n' })
    await startSession($)
    await runCommand($)
    const ui = await $.ui.mount(PANE)

    expect(String((await ring(ui))?.props.source)).toContain('dur="60s"')
    await ui.unmount()
  })
})

describe('a read that fails once a map was read', () => {
  test('keeps the map, stale: the failure, the time of the last read, nothing to launch', async ($, on) => {
    const git = switchableGit(gitListing(CONTRACT_MAP))
    const tree: Tree = {
      ...CONTRACT_TREE,
      [`${CONTRACT_ISSUES}/03-grilling-b.md`]:
        '# 03 — Grilling B\n\nType: `wayfinder:grilling`\nStatus: open\nBloqué par: 02\n',
    }
    const { clock } = repository(on, tree, { git })
    await startSession($)
    const ui = await $.ui.mount(PANE)
    expect(await buttons(ui)).toContain('next')
    expect(await buttons(ui)).toContain(`start-${CONTRACT_ISSUES}/03-grilling-b.md`)

    await clock.advance(20_000)
    git.current = failingGit()
    await ui.press({ key: 'refresh' })

    expect(await ui.find({ type: 'Text', text: 'Tracker unreachable' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'fatal: detected dubious ownership' })).toBeDefined()
    expect((await ui.find({ type: 'Text', text: 'Showing the last successful read' }))?.text).toBe(
      'Showing the last successful read, 14:02:31.',
    )
    expect(await ui.find({ type: 'Text', text: 'retrying' })).toBeDefined()
    expect((await ui.findAll({ type: 'Markdown' })).length).toBe(4)
    expect((await buttons(ui)).filter(key => !key?.startsWith('toggle-'))).toEqual(['refresh', 'close'])
    await ui.unmount()
  })

  test('the timer keeps trying, and the first read that succeeds clears it', async ($, on) => {
    const working = gitListing(CONTRACT_MAP)
    const git = switchableGit(working)
    const { clock } = repository(on, CONTRACT_TREE, { git })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    git.current = failingGit()
    await ui.press({ key: 'refresh' })
    await clock.advance(5_000)
    expect(await ui.find({ type: 'Box', key: 'stale' })).toBeDefined()

    git.current = working
    await clock.advance(5_000)
    expect(await ui.find({ type: 'Box', key: 'stale' })).toBeUndefined()
    expect(await buttons(ui)).toContain('next')
    expect(await ui.find({ type: 'Text', text: 'live' })).toBeDefined()
    await ui.unmount()
  })
})

describe('the timer on GitHub', () => {
  const GITHUB_TREE: Tree = { 'docs/agents/issue-tracker.md': '# Issue tracker: GitHub\n' }

  /** `gh` as GitHub answers a conditional request: `304` while the `ETag` is current. */
  const conditional = (call: GhCall): GhAnswer =>
    headerOf(call, 'If-None-Match') === PROBE_ETAG ? notModified() : pollAnswer()

  const kinds = (gh: FakeGh) =>
    gh.calls.map(call => (isPoll(call) ? 'poll' : isMapRead(call) ? 'map' : 'maps'))

  test('polls the map on show every 30 s by its ETag, and lists the maps every 5 min', async ($, on) => {
    const gh = probeGh({ poll: conditional })
    const { clock } = repository(on, GITHUB_TREE, { gh })
    await startSession($)
    expect(kinds(gh)).toEqual(['maps', 'poll', 'map'])

    await clock.advance(25_000)
    expect(kinds(gh)).toEqual(['maps', 'poll', 'map'])

    await clock.advance(5_000)
    expect(kinds(gh)).toEqual(['maps', 'poll', 'map', 'poll'])

    await clock.advance(240_000)
    expect(kinds(gh).slice(4)).toEqual(Array(8).fill('poll'))

    await clock.advance(30_000)
    expect(kinds(gh).slice(12, 13)).toEqual(['maps'])
  })

  test('"Refresh" and the end of a turn read the map in full, whatever the ETag says', async ($, on) => {
    const gh = probeGh({ poll: conditional })
    repository(on, GITHUB_TREE, { gh })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: 'refresh' })
    expect(kinds(gh).slice(3)).toEqual(['maps', 'poll', 'map'])

    await completeTurn($)
    expect(kinds(gh).slice(6)).toEqual(['maps', 'poll', 'map'])
    expect(String((await ring(ui))?.props.source)).toContain('dur="30s"')
    await ui.unmount()
  })

  test('a rate limit is waited for: no read and no "Refresh" until it lifts (ASSUMED FORM)', async ($, on) => {
    let isLimited = false
    const probe = probeGh({ poll: conditional })
    const gh: FakeGh = {
      calls: probe.calls,
      run: async (argv, init) => {
        if (!isLimited) return probe.run(argv, init)
        probe.calls.push({ argv, cwd: init?.cwd })

        return rateLimited({ 'Retry-After': '600' })
      },
    }
    const { clock } = repository(on, GITHUB_TREE, { gh })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    isLimited = true
    await clock.advance(30_000)
    expect(await ui.find({ type: 'Text', text: 'GitHub rate limit reached' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'Reading resumes at' })).toBeDefined()
    expect(await buttons(ui)).not.toContain('refresh')
    expect(await buttons(ui)).not.toContain('next')
    expect(await ring(ui)).toBeUndefined()

    const asked = gh.calls.length
    await clock.advance(595_000)
    await completeTurn($)
    expect(gh.calls.length).toBe(asked)

    isLimited = false
    await clock.advance(5_000)
    expect(gh.calls.length).toBeGreaterThan(asked)
    expect(await ui.find({ type: 'Box', key: 'stale' })).toBeUndefined()
    expect(await buttons(ui)).toContain('refresh')
    await ui.unmount()
  })
})
