import { describe, expect, test } from 'claude-code/testing'
import { ROOT, gitFailing, type Tree } from './fake-fs'
import { CONTRACT_ISSUES, CONTRACT_MAP, CONTRACT_TREE } from './fixtures/contract-map'
import { PANE, repository, runCommand, startSession } from './pane-kit'

const OPENED = [{ id: 'maps', title: 'Wayfinder' }]

/** The contract scenario with its claim lifted: ticket 03 is ready. */
const READY_TREE: Tree = {
  ...CONTRACT_TREE,
  [`${CONTRACT_ISSUES}/03-grilling-b.md`]: `# 03 — Grilling B

Type: \`wayfinder:grilling\`
Status: open
Bloqué par: 02

## Question

B ?
`,
}

/** A second map, all done, in a folder that sorts before the scenario's. */
const DONE_MAP = '.scratch/done/MAP.md'
const TWO_MAPS: Tree = {
  ...CONTRACT_TREE,
  [DONE_MAP]: `# Carte — finie

Label: \`wayfinder:map\`

## Not yet specified

## Out of scope
`,
  '.scratch/done/issues/01-fait.md': `# 01 — Fait

Type: \`wayfinder:research\`
Status: closed
Bloqué par: —
`,
}

const SELECTION = `selected-map:${ROOT}`

/** What each drawing of the pane says it shows, in order. */
const alts = async (ui: { findAll(query: { type: string }): Promise<{ props: Record<string, unknown> }[]> }) =>
  (await ui.findAll({ type: 'Svg' })).map(svg => String(svg.props.alt))

describe('opening the pane', () => {
  test('a session of a repository with a map opens it', async ($, on) => {
    const { opened } = repository(on, CONTRACT_TREE)

    await startSession($)

    expect(opened).toEqual(OPENED)
  })

  test('a session of a repository without a map stays silent', async ($, on) => {
    const { opened } = repository(on, { 'README.md': '# Nothing\n' })

    await startSession($)

    expect(opened).toEqual([])
  })

  test('/wayfinder-pane opens it on "No map" where there is none', async ($, on) => {
    const { opened } = repository(on, { 'README.md': '# Nothing\n' })
    await startSession($)

    await runCommand($)
    const ui = await $.ui.mount(PANE)

    expect(opened).toEqual(OPENED)
    expect((await ui.find({ type: 'Text', text: 'No map' }))?.text).toBe('No map')
    expect(await ui.find({ type: 'Text', text: '/wayfinder <your idea>' })).toBeDefined()
    await ui.unmount()
  })

  test('a pane the person closed stays closed at a reload, until asked for', async ($, on) => {
    const { opened } = repository(on, CONTRACT_TREE)
    // What the `ui.close` hook wrote when the person closed the pane.
    on('state.get', { key: 'isClosed' }, () => ({ value: { value: true, version: 0 } }))

    await startSession($)
    expect(opened).toEqual([])

    await runCommand($)
    expect(opened).toEqual(OPENED)
  })

  test('a tracker no adapter reads opens the pane on its name', async ($, on) => {
    const { opened } = repository(on, {
      ...CONTRACT_TREE,
      'docs/agents/issue-tracker.md': '# Issue tracker: GitLab\n',
    })

    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect(opened).toEqual(OPENED)
    expect(await ui.find({ type: 'Text', text: 'Unknown tracker: GitLab' })).toBeDefined()
    expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
    await ui.unmount()
  })

  test('a tracker that fails opens the pane on its exact message', async ($, on) => {
    const { opened } = repository(on, CONTRACT_TREE, {
      git: gitFailing(128, 'fatal: detected dubious ownership\n'),
    })

    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect(opened).toEqual(OPENED)
    expect(await ui.find({ type: 'Text', text: 'Tracker failure: unreachable' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'fatal: detected dubious ownership' })).toBeDefined()
    await ui.unmount()
  })
})

describe('the tickets of a map', () => {
  test('one row per ticket, by number: state, number, title as a link, what explains it', async ($, on) => {
    repository(on, CONTRACT_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    const rows = (await ui.findAll({ type: 'Box' })).filter(box => box.key?.startsWith('row-'))
    const read = (row: (typeof rows)[number]) => JSON.stringify(row.children)
    expect(rows.map(row => row.key)).toEqual(
      ['02-recherche-a', '03-grilling-b', '04-tache-c', '05-prototype-d'].map(
        name => `row-${CONTRACT_ISSUES}/${name}.md`,
      ),
    )

    const titles = (await ui.findAll({ type: 'Markdown' })).map(markdown => markdown.props.text)
    expect(titles).toEqual([
      `[Recherche A](${CONTRACT_ISSUES}/02-recherche-a.md)`,
      `[Grilling B](${CONTRACT_ISSUES}/03-grilling-b.md)`,
      `[Tâche C](${CONTRACT_ISSUES}/04-tache-c.md)`,
      `[Prototype D](${CONTRACT_ISSUES}/05-prototype-d.md)`,
    ])

    const states = (await ui.findAll({ type: 'Svg' }))
      .map(svg => svg.props.alt)
      .filter(alt => ['done', 'in progress', 'ready', 'blocked', 'error'].includes(String(alt)))
    expect(states).toEqual(['done', 'in progress', 'blocked', 'blocked'])

    expect(read(rows[0]!)).toContain('"02"')
    expect(read(rows[1]!)).toContain('pgoergler')
    expect(read(rows[2]!)).toContain('blocked by 03')
    expect(read(rows[3]!)).toContain('blocked by 03')
    expect(read(rows[3]!)).not.toContain('blocked by 03, 02')
    await ui.unmount()
  })

  test('a long hint is cut before the title wraps', async ($, on) => {
    repository(on, CONTRACT_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    const claimant = await ui.find({ type: 'Text', text: 'pgoergler' })
    expect(claimant?.props.wrap).toBe('truncate-end')

    const row = (await ui.findAll({ type: 'Box' })).find(
      box => box.key === `row-${CONTRACT_ISSUES}/03-grilling-b.md`,
    )
    const [, , title, hint] = row?.children as { props: Record<string, unknown> }[]
    expect(Number(hint?.props.flexShrink)).toBeGreaterThan(Number(title?.props.flexShrink))
    expect(Number(hint?.props.minWidth)).toBeGreaterThan(0)
    await ui.unmount()
  })

  test('"Start" is drawn on the ready tickets alone, "Next" once', async ($, on) => {
    repository(on, READY_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    const buttons = (await ui.findAll({ type: 'Button' })).map(button => button.key)
    expect(buttons.filter(key => key?.startsWith('start-'))).toEqual([
      `start-${CONTRACT_ISSUES}/03-grilling-b.md`,
    ])
    expect(buttons.filter(key => key === 'next')).toEqual(['next'])
    expect(await ui.find({ type: 'Text', text: 'HITL' })).toBeDefined()
    await ui.unmount()
  })

  test('"Next" and "Start" are drawn, and say they launch nothing yet', async ($, on) => {
    const { toasts } = repository(on, READY_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: 'next' })
    await ui.press({ key: `start-${CONTRACT_ISSUES}/03-grilling-b.md` })

    expect(toasts).toEqual([
      'Wayfinder: "Next" is not wired yet.',
      'Wayfinder: "Start" is not wired yet.',
    ])
    await ui.unmount()
  })

  test('a ticket that breaks the convention has no state and no "Start"', async ($, on) => {
    repository(on, {
      ...READY_TREE,
      [`${CONTRACT_ISSUES}/03-grilling-b.md`]: '# 03 — Grilling B\n\nStatus: open\nBloqué par: 02\n',
    })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect(await ui.find({ type: 'Text', text: '1 error' })).toBeDefined()
    expect((await ui.findAll({ type: 'Svg' })).find(svg => svg.props.alt === 'error')).toBeDefined()
    expect((await ui.findAll({ type: 'Button' })).some(button => button.key?.startsWith('start-'))).toBe(
      false,
    )
    await ui.unmount()
  })
})

describe('the header of a map', () => {
  test('the selector names each map with its state, the badge the one on show', async ($, on) => {
    repository(on, TWO_MAPS)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    const select = await ui.find({ type: 'Select', key: 'map' })
    expect(select?.props.value).toBe(CONTRACT_MAP)
    expect(select?.props.options).toEqual([
      { value: DONE_MAP, label: 'Carte — finie — done' },
      { value: CONTRACT_MAP, label: 'Carte — sonde — in progress' },
    ])
    expect(await alts(ui)).toContain('map state: in progress')
    expect(await alts(ui)).toContain('1 of 4 tickets done, 1 in progress')
    expect((await ui.find({ type: 'Text', text: '/ 4' }))?.text).toBe('1 / 4')
    await ui.unmount()
  })

  test('the map last selected in this repository is the one shown', async ($, on) => {
    repository(on, TWO_MAPS, { stored: { [SELECTION]: DONE_MAP } })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect((await ui.find({ type: 'Select', key: 'map' }))?.props.value).toBe(DONE_MAP)
    expect(await alts(ui)).toContain('map state: done')
    await ui.unmount()
  })

  test('a remembered map that is gone gives way to the default', async ($, on) => {
    repository(on, TWO_MAPS, { stored: { [SELECTION]: '.scratch/gone/MAP.md' } })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect((await ui.find({ type: 'Select', key: 'map' }))?.props.value).toBe(CONTRACT_MAP)
    await ui.unmount()
  })

  test('selecting a map shows it, and remembers it for the repository', async ($, on) => {
    const { store } = repository(on, TWO_MAPS)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.select({ key: 'map', value: DONE_MAP })

    expect((await ui.find({ type: 'Select', key: 'map' }))?.props.value).toBe(DONE_MAP)
    expect((await ui.findAll({ type: 'Markdown' })).map(markdown => markdown.props.text)).toEqual([
      '[Fait](.scratch/done/issues/01-fait.md)',
    ])
    expect([...store]).toEqual([[SELECTION, DONE_MAP]])
    await ui.unmount()
  })

  test('"Refresh" reads the tracker again, the map on show kept', async ($, on) => {
    const { fs } = repository(on, TWO_MAPS)
    await startSession($)
    const ui = await $.ui.mount(PANE)
    await ui.select({ key: 'map', value: DONE_MAP })

    fs.write('.scratch/done/issues/02-nouveau.md', '# 02 — Nouveau\n\nType: `wayfinder:task`\nStatus: open\nBloqué par: —\n')
    await ui.press({ key: 'refresh' })

    expect((await ui.findAll({ type: 'Markdown' })).map(markdown => markdown.props.text)).toEqual([
      '[Fait](.scratch/done/issues/01-fait.md)',
      '[Nouveau](.scratch/done/issues/02-nouveau.md)',
    ])
    expect(await alts(ui)).toContain('map state: ready')
    await ui.unmount()
  })

  test('an error the map itself carries is written under the header', async ($, on) => {
    repository(on, {
      ...CONTRACT_TREE,
      [CONTRACT_MAP]: '# Carte — sonde\n\nLabel: `wayfinder:map`\n\n## Not yet specified\n',
    })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    expect((await ui.find({ type: 'Text', text: `${CONTRACT_MAP}:` }))?.props.color).toBe('error')
    await ui.unmount()
  })
})

describe('the folded sections', () => {
  const WITH_SECTIONS: Tree = {
    ...CONTRACT_TREE,
    [CONTRACT_MAP]: `# Carte — sonde

Label: \`wayfinder:map\`

## Not yet specified

- Le rythme, voir [la note](notes/rythme.md).
- Le catalogue.

## Out of scope

<!-- rien -->
`,
    '.scratch/probe/notes/rythme.md': '# Rythme\n',
    '.scratch/probe/prototypes/plateau/index.html': '<html></html>\n',
    'docs/adr/0001-moteur.md': '# Moteur\n',
  }

  test('three cards, folded, each with its count', async ($, on) => {
    repository(on, WITH_SECTIONS)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    for (const title of ['Not yet specified', 'Out of scope', 'Documents']) {
      expect((await ui.find({ type: 'Text', text: title }))?.props.weight).toBe('bold')
    }
    expect((await alts(ui)).filter(alt => alt.endsWith(' items'))).toEqual([
      '2 items',
      '0 items',
      '3 items',
    ])
    expect(await ui.find({ type: 'Markdown', text: 'rythme' })).toBeUndefined()
    await ui.unmount()
  })

  test('a section unfolds as the map wrote it, its links opened from the root', async ($, on) => {
    repository(on, WITH_SECTIONS)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: `toggle-${CONTRACT_MAP}:notYetSpecified` })
    expect((await ui.find({ type: 'Markdown', text: 'Le rythme' }))?.props.text).toBe(
      '- Le rythme, voir [la note](.scratch/probe/notes/rythme.md).\n- Le catalogue.',
    )

    await ui.press({ key: `toggle-${CONTRACT_MAP}:outOfScope` })
    expect(await ui.find({ type: 'Text', text: 'Nothing here.' })).toBeDefined()

    await ui.press({ key: `toggle-${CONTRACT_MAP}:notYetSpecified` })
    expect(await ui.find({ type: 'Markdown', text: 'Le rythme' })).toBeUndefined()
    await ui.unmount()
  })

  test('a document is a link to its file, a missing one is said missing', async ($, on) => {
    repository(on, WITH_SECTIONS)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: `toggle-${CONTRACT_MAP}:documents` })

    const links = (await ui.findAll({ type: 'Markdown' }))
      .map(markdown => String(markdown.props.text))
      .filter(text => !text.includes('/issues/'))
    expect(links).toEqual([
      '[notes/rythme.md](.scratch/probe/notes/rythme.md)',
      '[docs/adr/0001-moteur.md](docs/adr/0001-moteur.md)',
    ])
    expect((await ui.find({ type: 'Text', text: 'prototypes/plateau/' }))?.text).toBe(
      'prototypes/plateau/',
    )
    expect((await ui.find({ type: 'Text', text: 'CONTEXT.md' }))?.text).toBe(
      'CONTEXT.md · not created yet',
    )
    await ui.unmount()
  })
})

test('outside the desktop app the pane says where it draws', async ($, on) => {
  repository(on, CONTRACT_TREE)
  await startSession($)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })

  expect((await ui.find({ type: 'Text' }))?.text).toBe('Wayfinder draws in the desktop app only.')
  await ui.unmount()
})
