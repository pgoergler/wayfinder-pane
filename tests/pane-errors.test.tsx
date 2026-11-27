import { describe, expect, test } from 'claude-code/testing'
import type { WayfinderMap } from '../hooks/domain/model'
import { WAYFINDING_OPERATIONS } from '../hooks/local-markdown/convention'
import { RULES } from '../hooks/local-markdown/rules'
import { conventionErrors, fixPrompt } from '../hooks/pane/fixing'
import { LAUNCH_DELAY_MS, launchLink } from '../hooks/pane/launching'
import { ROOT, gitFailing, gitListing, type FakeGit, type Tree } from './fake-fs'
import {
  NOT_LOGGED_IN_MESSAGE,
  fakeGh,
  ghMissing,
  mapAnswer,
  notLoggedIn,
  probeGh,
  rateLimited,
} from './fake-gh'
import { CONTRACT_ISSUES, CONTRACT_MAP, CONTRACT_TREE } from './fixtures/contract-map'
import { PROBE_MAP } from './fixtures/github-probe'
import { PANE, repository, startSession } from './pane-kit'

const TICKET_04 = `${CONTRACT_ISSUES}/04-tache-c.md`
const TICKET_05 = `${CONTRACT_ISSUES}/05-prototype-d.md`

const MAP_WITHOUT_OUT_OF_SCOPE = '# Carte — sonde\n\nLabel: `wayfinder:map`\n\n## Not yet specified\n'
const TICKET_05_WITHOUT_BLOCKERS = '# 05 — Prototype D\n\nType: `wayfinder:prototype`\nStatus: open\n'
const TICKET_04_TWICE_WRONG = '# 04 — Tâche C\n\nStatus: in-progress\nBloqué par: 03\n'

/** The contract scenario, its map and its ticket 05 each breaking one rule. */
const BROKEN_TREE: Tree = {
  ...CONTRACT_TREE,
  [CONTRACT_MAP]: MAP_WITHOUT_OUT_OF_SCOPE,
  [TICKET_05]: TICKET_05_WITHOUT_BLOCKERS,
}

const GITHUB_TREE: Tree = { 'docs/agents/issue-tracker.md': '# Issue tracker: GitHub\n' }

type Node = { key?: string; text?: string; props: Record<string, unknown>; children?: unknown }
type Ui = {
  find(query: { type: string; text?: string; key?: string }): Promise<Node | undefined>
  findAll(query: { type: string; text?: string }): Promise<Node[]>
}

const buttons = async (ui: Ui) => (await ui.findAll({ type: 'Button' })).map(button => button.key)
const alts = async (ui: Ui) => (await ui.findAll({ type: 'Svg' })).map(svg => String(svg.props.alt))
const rows = async (ui: Ui) =>
  (await ui.findAll({ type: 'Box' })).map(box => box.key).filter(key => key?.startsWith('row-'))
const markdowns = async (ui: Ui) =>
  (await ui.findAll({ type: 'Markdown' })).map(markdown => String(markdown.props.text))
const ring = async (ui: Ui) =>
  (await ui.findAll({ type: 'Svg' })).find(svg => svg.props.alt === 'time to the next read')

describe('a ticket that breaks the convention', () => {
  test('counts its errors in red, folded behind a chevron', async ($, on) => {
    repository(on, { ...CONTRACT_TREE, [TICKET_04]: TICKET_04_TWICE_WRONG })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect((await ui.find({ type: 'Text', text: '2 errors' }))?.props.color).toBe('error')
    expect(await buttons(ui)).toContain(`errors-${TICKET_04}`)
    expect(await ui.find({ type: 'Text', text: '▸' })).toBeDefined()
    expect(await markdowns(ui)).not.toContain(RULES.typeRequired)
    await ui.unmount()
  })

  test('unfolded, it lists the rules it breaks under its row, dimmed, the file not repeated', async ($, on) => {
    repository(on, { ...CONTRACT_TREE, [TICKET_04]: TICKET_04_TWICE_WRONG })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: `errors-${TICKET_04}` })

    expect(await ui.find({ type: 'Text', text: '▾' })).toBeDefined()
    const rules = (await ui.findAll({ type: 'Markdown' })).filter(markdown =>
      [RULES.typeRequired, RULES.statusValue].includes(String(markdown.props.text) as never),
    )
    expect(rules.map(rule => rule.props.text).sort()).toEqual([RULES.statusValue, RULES.typeRequired].sort())
    expect(rules.every(rule => rule.props.dimColor === true)).toBe(true)
    expect((await markdowns(ui)).filter(text => text.includes(TICKET_04)).length).toBe(1)

    await ui.press({ key: `errors-${TICKET_04}` })
    expect(await markdowns(ui)).not.toContain(RULES.typeRequired)
    await ui.unmount()
  })
})

describe('an error the map itself carries', () => {
  test('is a row at the head of the tickets, named after the file of the map', async ($, on) => {
    repository(on, BROKEN_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect((await rows(ui))[0]).toBe('row-map')
    expect(await ui.find({ type: 'Text', text: '··' })).toBeDefined()
    expect(await markdowns(ui)).toContain(`[MAP.md](${CONTRACT_MAP})`)
    expect(await buttons(ui)).toContain(`errors-${CONTRACT_MAP}`)
    expect(await markdowns(ui)).not.toContain(RULES.mapOutOfScope)

    await ui.press({ key: `errors-${CONTRACT_MAP}` })
    expect(await markdowns(ui)).toContain(RULES.mapOutOfScope)
    await ui.unmount()
  })

  test('a red badge counts every error, of the map and of its tickets, before the state of the map', async ($, on) => {
    repository(on, { ...BROKEN_TREE, [TICKET_04]: TICKET_04_TWICE_WRONG })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    const drawn = await alts(ui)
    expect(drawn).toContain('4 convention errors')
    expect(drawn.indexOf('4 convention errors')).toBe(drawn.findIndex(alt => alt.startsWith('map state:')) - 1)
    const badge = (await ui.findAll({ type: 'Svg' })).find(svg => svg.props.alt === '4 convention errors')
    expect(String(badge?.props.source)).toContain('>4 errors<')
    await ui.unmount()
  })

  test('a map that follows the convention has no such row and no such badge', async ($, on) => {
    repository(on, CONTRACT_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect(await rows(ui)).not.toContain('row-map')
    expect((await alts(ui)).some(alt => alt.includes('convention error'))).toBe(false)
    await ui.unmount()
  })
})

test('a blocker that cannot be read is counted, never cut short', async ($, on) => {
  repository(on, {
    ...CONTRACT_TREE,
    [TICKET_04]: '# 04 — Tâche C\n\nType: `wayfinder:task`\nStatus: open\nBloqué par: 03, on ne sait quoi\n',
  })
  await startSession($)
  const ui = await $.ui.mount(PANE)

  expect(await ui.find({ type: 'Text', text: 'blocked by 03, 1 unreadable reference' })).toBeDefined()
  await ui.unmount()
})

describe('a tracker that fails before any map was read', () => {
  test('gh not signed in: what it means, its exact message, the command to run and to copy', async ($, on) => {
    const { copied, toasts } = repository(on, GITHUB_TREE, { gh: fakeGh(() => notLoggedIn()) })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect((await ui.find({ type: 'Text', text: 'GitHub CLI is not signed in' }))?.props.size).toBe('heading')
    expect(
      await ui.find({
        type: 'Text',
        text: 'This repository keeps its maps on GitHub; the pane reads them with gh.',
      }),
    ).toBeDefined()
    expect(await markdowns(ui)).toContain(`\`\`\`\n${NOT_LOGGED_IN_MESSAGE}\n\`\`\``)
    expect(await ui.find({ type: 'Text', text: 'Sign in from a terminal, then refresh:' })).toBeDefined()
    expect((await ui.find({ type: 'Text', text: 'gh auth login' }))?.props.mono).toBe(true)
    expect(await ui.find({ type: 'Text', text: 'Checked again every 30 s.' })).toBeDefined()
    expect(String((await ring(ui))?.props.source)).toContain('dur="30s"')
    expect(await buttons(ui)).toEqual(['copy', 'refresh', 'close'])

    await ui.press({ key: 'copy' })
    expect(copied).toEqual(['gh auth login'])
    expect(toasts).toEqual(['Command copied'])
    await ui.unmount()
  })

  test('a command that could not be copied says why', async ($, on) => {
    const { toasts } = repository(on, GITHUB_TREE, {
      gh: fakeGh(() => notLoggedIn()),
      copy: async () => ({ exitCode: 1, stdout: '', stderr: 'pbcopy: no pasteboard\n' }),
    })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: 'copy' })

    expect(toasts).toEqual(['Wayfinder: the command was not copied (pbcopy exited 1): pbcopy: no pasteboard'])
    await ui.unmount()
  })

  test('gh missing: the command installs it and signs in', async ($, on) => {
    const { copied } = repository(on, GITHUB_TREE, { gh: ghMissing() })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect(await ui.find({ type: 'Text', text: 'GitHub CLI not found' })).toBeDefined()
    // Under a test the engine names the call once more in front of the rejection.
    expect((await markdowns(ui))[0]).toMatch(/^```\n.*failed to start: ENOENT: Executable not found in \$PATH: "gh"\n```$/)
    expect(await ui.find({ type: 'Text', text: 'Install it, sign in, then refresh:' })).toBeDefined()
    await ui.press({ key: 'copy' })
    expect(copied).toEqual(['brew install gh && gh auth login'])
    await ui.unmount()
  })

  test('a rate limit: nothing to do but wait, until a named time (ASSUMED FORM)', async ($, on) => {
    repository(on, GITHUB_TREE, { gh: fakeGh(() => rateLimited({ 'Retry-After': '600' })) })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect(await ui.find({ type: 'Text', text: 'GitHub rate limit reached' })).toBeDefined()
    expect(
      await ui.find({ type: 'Text', text: 'GitHub refuses further reads for now. Nothing to do but wait.' }),
    ).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'Reading resumes at 14:12, in 10 min.' })).toBeDefined()
    expect(await buttons(ui)).toEqual(['close'])
    expect(await ring(ui)).toBeUndefined()
    await ui.unmount()
  })

  test('a tracker that does not answer: its message, and the rhythm it is tried again at', async ($, on) => {
    repository(on, CONTRACT_TREE, { git: gitFailing(128, 'fatal: detected dubious ownership\n') })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect(await ui.find({ type: 'Text', text: 'Tracker unreachable' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'The tracker did not answer.' })).toBeDefined()
    expect(await markdowns(ui)).toEqual(['```\nfatal: detected dubious ownership\n```'])
    expect(await ui.find({ type: 'Text', text: 'Trying again every 5 s.' })).toBeDefined()
    expect(String((await ring(ui))?.props.source)).toContain('dur="5s"')
    expect(await buttons(ui)).toEqual(['refresh', 'close'])
    await ui.unmount()
  })

  test('a tracker no adapter reads: which ones are read, a link to the document, no ring', async ($, on) => {
    repository(on, { ...CONTRACT_TREE, 'docs/agents/issue-tracker.md': '# Issue tracker: GitLab\n' })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect(await ui.find({ type: 'Text', text: 'Unknown tracker: GitLab' })).toBeDefined()
    expect(
      await ui.find({
        type: 'Text',
        text: 'The tracker document declares a tracker this pane cannot read. It reads « Local Markdown » and « GitHub ».',
      }),
    ).toBeDefined()
    expect(await markdowns(ui)).toEqual(['[docs/agents/issue-tracker.md](docs/agents/issue-tracker.md)'])
    expect(await ui.find({ type: 'Text', text: 'Read again when the document changes.' })).toBeDefined()
    expect(await ring(ui)).toBeUndefined()
    expect(await buttons(ui)).toEqual(['refresh', 'close'])
    await ui.unmount()
  })
})

describe('"Fix"', () => {
  const PROMPT = [
    `Fix the wayfinder map « Carte — sonde » (${CONTRACT_MAP}): it breaks the local markdown convention in 2 places.`,
    '',
    `1. ${CONTRACT_MAP} — A map has an \`## Out of scope\` section.`,
    `2. ${TICKET_05} — \`Bloqué par:\` or \`Blocked by:\` is required: \`—\` for no blocker.`,
    '',
    'Fix alone what is mechanical. Ask me whenever a fix needs judgement (a missing blocker, a suffix that contradicts the type). Do not resolve any ticket.',
    '',
    'Then check docs/agents/issue-tracker.md: if it has no « Wayfinding operations » section, write the one below; if it has a different one, show me the difference and ask before replacing it; if the document is missing, tell me and ask where to write it.',
    '',
    WAYFINDING_OPERATIONS,
  ].join('\n')

  const mend = (fs: { write(path: string, content: string): void }) => {
    fs.write(CONTRACT_MAP, String(CONTRACT_TREE[CONTRACT_MAP]))
    fs.write(TICKET_05, String(CONTRACT_TREE[TICKET_05]))
  }

  test('is offered at the right of "Next" and "Refresh", on a map that breaks the convention', async ($, on) => {
    repository(on, BROKEN_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    const header = (await buttons(ui)).filter(key => ['next', 'refresh', 'fix'].includes(String(key)))
    expect(header).toEqual(['next', 'refresh', 'fix'])
    await ui.unmount()
  })

  test('is not offered on a map that follows it', async ($, on) => {
    repository(on, CONTRACT_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect(await buttons(ui)).not.toContain('fix')
    await ui.unmount()
  })

  test('is not offered on a GitHub map: its errors are shown, the local convention does not mend them', async ($, on) => {
    repository(on, GITHUB_TREE, {
      gh: probeGh({ map: () => mapAnswer({ ...PROBE_MAP, body: '## Destination\n\nSonde.\n' }) }),
    })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect(await alts(ui)).toContain('2 convention errors')
    expect(await buttons(ui)).not.toContain('fix')
    await ui.unmount()
  })

  test('opens a session whose prompt names the map, lists the errors and carries the convention', async ($, on) => {
    const { links } = repository(on, BROKEN_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: 'fix' })

    expect(links).toEqual([`claude://code/new?q=${encodeURIComponent(PROMPT)}&folder=${encodeURIComponent(ROOT)}`])
    expect(await ui.find({ type: 'Markdown', text: 'Fix the wayfinder map' })).toBeUndefined()
    await ui.unmount()
  })

  test('one error is one place; the errors of the map come first, then the tickets by number', () => {
    const error = (file: string) => ({ file, rule: `rule of ${file}` })
    const map = {
      ref: { id: 'm/MAP.md', title: 'M', location: 'm' },
      tickets: [
        { number: 7, errors: [error('07')] },
        { number: 2, errors: [error('02'), error('02 again')] },
        { number: 3, errors: [] },
      ],
      errors: [error('m/MAP.md')],
    } as unknown as WayfinderMap

    expect(conventionErrors(map).map(found => found.file)).toEqual(['m/MAP.md', '02', '02 again', '07'])
    expect(fixPrompt({ ...map, tickets: [], errors: [error('m/MAP.md')] }).split('\n')[0]).toBe(
      'Fix the wayfinder map « M » (m/MAP.md): it breaks the local markdown convention in 1 place.',
    )
    expect(launchLink('/r', fixPrompt(map))).toContain('%0A1.%20m%2FMAP.md%20%E2%80%94%20rule')
  })

  test('"fixing…" takes its place, not to be pressed, until a read finds no error left', async ($, on) => {
    const { fs, clock } = repository(on, BROKEN_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: 'fix' })
    expect((await ui.find({ type: 'Text', text: 'fixing…' }))?.props.dimColor).toBe(true)
    expect(await buttons(ui)).not.toContain('fix')

    fs.write(TICKET_05, String(CONTRACT_TREE[TICKET_05]))
    await clock.advance(5_000)
    expect(await ui.find({ type: 'Text', text: 'fixing…' })).toBeDefined()
    expect(await alts(ui)).toContain('1 convention error')

    mend(fs)
    await clock.advance(5_000)
    expect(await ui.find({ type: 'Text', text: 'fixing…' })).toBeUndefined()
    expect(await buttons(ui)).not.toContain('fix')
    expect(await rows(ui)).not.toContain('row-map')
    expect((await alts(ui)).some(alt => alt.includes('convention error'))).toBe(false)
    await ui.unmount()
  })

  test('nothing mended after 5 minutes, "Fix" is offered again', async ($, on) => {
    const { clock } = repository(on, BROKEN_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'fix' })

    await clock.advance(LAUNCH_DELAY_MS - 5_000)
    expect(await ui.find({ type: 'Text', text: 'fixing…' })).toBeDefined()

    await clock.advance(5_000)
    expect(await ui.find({ type: 'Text', text: 'fixing…' })).toBeUndefined()
    expect(await buttons(ui)).toContain('fix')
    await ui.unmount()
  })

  test('a read without an error ends the wait: an error that comes back offers "Fix"', async ($, on) => {
    const { fs, clock } = repository(on, BROKEN_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'fix' })
    mend(fs)
    await clock.advance(5_000)

    fs.write(TICKET_05, TICKET_05_WITHOUT_BLOCKERS)
    await clock.advance(5_000)

    expect(await ui.find({ type: 'Text', text: 'fixing…' })).toBeUndefined()
    expect(await buttons(ui)).toContain('fix')
    await ui.unmount()
  })

  test('a link that does not open says so, and nothing is waited for', async ($, on) => {
    const { toasts } = repository(on, BROKEN_TREE, {
      open: async () => ({ exitCode: 1, stdout: '', stderr: 'No application knows how to open URL\n' }),
    })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: 'fix' })

    expect(toasts).toEqual([
      'Wayfinder: the session link did not open (open exited 1): No application knows how to open URL',
    ])
    expect(await buttons(ui)).toContain('fix')
    await ui.unmount()
  })

  test('is not offered on a stale map: what it calls an error may not be one any more', async ($, on) => {
    const working = gitListing(CONTRACT_MAP)
    const git: FakeGit = { calls: working.calls, run: (argv, init) => current.run(argv, init) }
    let current = working
    repository(on, BROKEN_TREE, { git })
    await startSession($)
    const ui = await $.ui.mount(PANE)
    expect(await buttons(ui)).toContain('fix')

    current = gitFailing(128, 'fatal: detected dubious ownership\n')
    await ui.press({ key: 'refresh' })

    expect(await ui.find({ type: 'Box', key: 'stale' })).toBeDefined()
    expect(await buttons(ui)).not.toContain('fix')
    expect(await alts(ui)).toContain('2 convention errors')
    await ui.unmount()
  })
})
