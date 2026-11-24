import { describe, expect, test } from 'claude-code/testing'
import {
  isTrackerFailure,
  type Blocker,
  type MapRef,
  type Ticket,
  type TicketMode,
  type WayfinderMap,
} from '../hooks/domain/model'
import { RULES } from '../hooks/local-markdown/rules'
import { createLocalMarkdownTracker } from '../hooks/local-markdown/tracker'
import { expectContractScenario } from './contract'
import { fakeFs, noGitRepository, ROOT, type FakeFs, type Tree } from './fake-fs'
import { CONTRACT_ISSUES, CONTRACT_MAP, CONTRACT_TREE } from './fixtures/contract-map'

const REF: MapRef = { id: CONTRACT_MAP, title: 'Carte — sonde', location: '.scratch/probe' }

const RESEARCH = `${CONTRACT_ISSUES}/02-recherche-a.md`
const GRILLING = `${CONTRACT_ISSUES}/03-grilling-b.md`
const TASK = `${CONTRACT_ISSUES}/04-tache-c.md`
const PROTOTYPE = `${CONTRACT_ISSUES}/05-prototype-d.md`

const trackerOver = (fs: FakeFs) =>
  createLocalMarkdownTracker({ fs, run: noGitRepository().run, root: ROOT })

const readMap = async (tree: Tree): Promise<WayfinderMap> => {
  const result = await trackerOver(fakeFs(tree)).readMap(REF)
  if (isTrackerFailure(result)) throw new Error(`unexpected failure: ${result.message}`)

  return result
}

/** The reference tree, with one file rewritten. */
const edited = (path: string, edit: (content: string) => string): Tree => {
  const content = CONTRACT_TREE[path]
  if (content === undefined) throw new Error(`not in the reference tree: ${path}`)

  return { ...CONTRACT_TREE, [path]: edit(content) }
}

const replacing = (path: string, from: string, to: string): Tree =>
  edited(path, content => {
    if (!content.includes(from)) throw new Error(`${path} does not hold: ${from}`)

    return content.replace(from, to)
  })

const ticketAt = (map: WayfinderMap, path: string): Ticket => {
  const ticket = map.tickets.find(candidate => candidate.id === path)
  if (ticket === undefined) throw new Error(`no ticket at ${path}`)

  return ticket
}

const readTicket = async (tree: Tree, path: string): Promise<Ticket> =>
  ticketAt(await readMap(tree), path)

describe('the reference map', () => {
  test('reads as the scenario of the contract test', async () => {
    expectContractScenario(await readMap(CONTRACT_TREE))
  })

  test('a ticket is identified by its file, a map by its own', async () => {
    const map = await readMap(CONTRACT_TREE)

    expect(map.ref).toEqual(REF)
    expect(map.tickets.map(ticket => ticket.id)).toEqual([RESEARCH, GRILLING, TASK, PROTOTYPE])
  })

  test('reads the same with English keys, in any case', async () => {
    const tree = {
      ...replacing(GRILLING, 'Réclamé par: pgoergler\nBloqué par: 02', 'ASSIGNEE: pgoergler\nblocked by: 02'),
      [RESEARCH]: '# 02 — Recherche A\n\ntype: WAYFINDER:RESEARCH (afk)\nSTATUS : Closed\nBlocked By: —\n',
    }

    expectContractScenario(await readMap(tree))
  })
})

describe('the sections of a map', () => {
  test('Not yet specified and Out of scope are rendered as written', async () => {
    const map = await readMap(
      edited(CONTRACT_MAP, content =>
        content
          .replace('## Not yet specified\n', '## NOT YET specified\n\n- **Fog**: dim.\n\n### Deeper\n\nStill fog.\n')
          .replace('## Out of scope\n', '## Out of scope\n\n- Sharing the mod.\n\n## Appendix\n\nNot read.\n'),
      ),
    )

    expect(map.notYetSpecified).toBe('- **Fog**: dim.\n\n### Deeper\n\nStill fog.')
    expect(map.outOfScope).toBe('- Sharing the mod.')
    expect(map.errors).toEqual([])
  })

  test('a heading inside a code fence does not end a section', async () => {
    const map = await readMap(
      replacing(CONTRACT_MAP, '## Not yet specified\n', '## Not yet specified\n\n```md\n## Out of scope\n```\n'),
    )

    expect(map.notYetSpecified).toBe('```md\n## Out of scope\n```')
    expect(map.outOfScope).toBe('')
  })
})

describe('the tickets of a map', () => {
  test('are the NN-*.md files of the issues folder, in the order of their numbers', async () => {
    const ticket = (title: string) => `# ${title}\n\nType: wayfinder:task\nStatus: open\nBloqué par: —\n`
    const map = await readMap({
      [CONTRACT_MAP]: CONTRACT_TREE[CONTRACT_MAP] ?? '',
      '.scratch/probe/Issues/10-ten.md': ticket('10 — Ten'),
      '.scratch/probe/Issues/9-nine.md': ticket('Nine'),
      '.scratch/probe/Issues/100-hundred.MD': ticket('100: not a prefix of the convention'),
      '.scratch/probe/Issues/README.md': '# Not a ticket\n',
      '.scratch/probe/Issues/notes.txt': 'not a ticket',
      '.scratch/probe/Issues/archive/01-old.md': ticket('01 — Old'),
      '.scratch/probe/research/01-notes.md': '# Not a ticket either\n',
    })

    expect(map.tickets.map(({ number, title, errors }) => ({ number, title, errors }))).toEqual([
      { number: 9, title: 'Nine', errors: [] },
      { number: 10, title: 'Ten', errors: [] },
      { number: 100, title: '100: not a prefix of the convention', errors: [] },
    ])
  })

  test('a map without an issues folder has no ticket', async () => {
    const map = await readMap({ [CONTRACT_MAP]: CONTRACT_TREE[CONTRACT_MAP] ?? '' })

    expect(map.tickets).toEqual([])
    expect(map.errors).toEqual([])
  })

  test('the Tickets line of the map is not read', async () => {
    const map = await readMap(
      replacing(CONTRACT_MAP, 'Label: `wayfinder:map`', 'Label: `wayfinder:map`\nTickets: `elsewhere/`'),
    )

    expect(map.tickets.length).toBe(4)
  })

  test('a header line below the first section is not read', async () => {
    const ticket = await readTicket(
      replacing(TASK, 'C.\n', 'C.\n\nStatus: blocked\nType: nonsense\nBloqué par: 99\n'),
      TASK,
    )

    expect(ticket.errors).toEqual([])
    expect(ticket.open).toBe(true)
  })

  test('free header lines are ignored', async () => {
    const ticket = await readTicket(
      replacing(TASK, 'Status: open', 'Status: open\nCarte: `../MAP.md`\nLivrable : un fichier\nAssets: none'),
      TASK,
    )

    expect(ticket.errors).toEqual([])
  })
})

describe('the type and the mode of a ticket', () => {
  const cases: [string, Ticket['type'], TicketMode][] = [
    ['wayfinder:research', 'research', 'AFK'],
    ['wayfinder:research (AFK)', 'research', 'AFK'],
    ['wayfinder:prototype', 'prototype', 'HITL'],
    ['`wayfinder:prototype` (HITL)', 'prototype', 'HITL'],
    ['wayfinder:grilling', 'grilling', 'HITL'],
    ['wayfinder:decision', 'decision', 'HITL'],
    ['`wayfinder:decision (hitl)`', 'decision', 'HITL'],
    ['wayfinder:task', 'task', 'unknown'],
    ['wayfinder:task (HITL)', 'task', 'HITL'],
    ['`wayfinder:task`(AFK)', 'task', 'AFK'],
  ]
  for (const [written, type, mode] of cases) {
    test(`Type: ${written}`, async () => {
      const ticket = await readTicket(replacing(TASK, '`wayfinder:task`', written), TASK)

      expect({ type: ticket.type, mode: ticket.mode, errors: ticket.errors }).toEqual({
        type,
        mode,
        errors: [],
      })
    })
  }
})

describe('the status of a ticket', () => {
  const cases: [string, boolean][] = [
    ['open', true],
    ['needs-triage', true],
    ['needs-info', true],
    ['ready-for-agent', true],
    ['ready-for-human', true],
    ['`Ready-For-Human`', true],
    ['closed', false],
    ['wontfix', false],
    ['WONTFIX', false],
  ]
  for (const [written, open] of cases) {
    test(`Status: ${written}`, async () => {
      const ticket = await readTicket(replacing(TASK, 'Status: open', `Status: ${written}`), TASK)

      expect({ open: ticket.open, errors: ticket.errors }).toEqual({ open, errors: [] })
    })
  }
})

describe('the claim of a ticket', () => {
  const cases: [string, string, string | null][] = [
    ['no line: unclaimed', '', null],
    ['a dash: unclaimed', 'Réclamé par: —\n', null],
    ['a hyphen: unclaimed', 'Assignee: -\n', null],
    ['free text, as written', 'Réclamé par: Paul GOERGLER (session du 2026-11-25)\n', 'Paul GOERGLER (session du 2026-11-25)'],
    ['several names stay one text', 'Assignee: ana, bob\n', 'ana, bob'],
  ]
  for (const [name, line, claimant] of cases) {
    test(name, async () => {
      const ticket = await readTicket(replacing(TASK, 'Bloqué par', `${line}Bloqué par`), TASK)

      expect({ claimant: ticket.claimant, errors: ticket.errors }).toEqual({ claimant, errors: [] })
    })
  }

  test('the claim of a closed ticket is not checked', async () => {
    const ticket = await readTicket(
      replacing(RESEARCH, 'Bloqué par', 'Réclamé par:\nClaimed by: someone\nBloqué par'),
      RESEARCH,
    )

    expect({ claimant: ticket.claimant, errors: ticket.errors }).toEqual({ claimant: null, errors: [] })
  })
})

describe('the blockers of a ticket', () => {
  const ELSEWHERE = 'docs/elsewhere.md'
  const elsewhere = (status: string) => `# A decision elsewhere\n\nStatus: ${status}\n`
  const inMap = (path: string): Blocker => ({ kind: 'ticket', ticketId: path })
  const unknown = (label: string): Blocker => ({ kind: 'external', label, state: 'unknown' })

  const cases: [string, string, Tree, Blocker[]][] = [
    ['a dash: none', '—', {}, []],
    ['a hyphen: none', '-', {}, []],
    ['numbers, with or without their zero', '02, 3', {}, [inMap(RESEARCH), inMap(GRILLING)]],
    [
      'file names, with or without backticks, in any case',
      '`02-recherche-a.md`, 03-Grilling-B.md',
      {},
      [inMap(RESEARCH), inMap(GRILLING)],
    ],
    ['a path that leads to a ticket of the map', './../issues/02-recherche-a.md', {}, [inMap(RESEARCH)]],
    [
      'an open file outside the map, by its path from the ticket',
      '../../../docs/elsewhere.md',
      { [ELSEWHERE]: elsewhere('needs-info') },
      [{ kind: 'external', label: 'A decision elsewhere', url: ELSEWHERE, state: 'open' }],
    ],
    [
      'a closed file outside the map',
      '`../../../docs/elsewhere.md`',
      { [ELSEWHERE]: elsewhere('Closed') },
      [{ kind: 'external', label: 'A decision elsewhere', url: ELSEWHERE, state: 'closed' }],
    ],
    [
      'a ticket of another map, named without its number',
      '../../other/issues/07-far.md',
      { '.scratch/other/issues/07-far.md': '# 07 — Far\n\nStatus: open\n' },
      [{ kind: 'external', label: 'Far', url: '.scratch/other/issues/07-far.md', state: 'open' }],
    ],
    [
      'a file outside the map whose status cannot be read',
      '../../../docs/elsewhere.md',
      { [ELSEWHERE]: elsewhere('blocked') },
      [unknown('../../../docs/elsewhere.md')],
    ],
    [
      'a file outside the map without a title',
      '../../../docs/elsewhere.md',
      { [ELSEWHERE]: 'Status: open\n' },
      [unknown('../../../docs/elsewhere.md')],
    ],
    ['a path that leads nowhere', '../nowhere.md', {}, [unknown('../nowhere.md')]],
    ['a path that leads to a folder', '../issues', {}, [unknown('../issues')]],
    ['a number that no ticket of the map bears', '42', {}, [unknown('42')]],
    ['free text', 'the budget vote, #12', {}, [unknown('the budget vote'), unknown('#12')]],
  ]
  for (const [name, written, more, blockers] of cases) {
    test(name, async () => {
      const tree = { ...replacing(PROTOTYPE, 'Bloqué par: 03, 02', `Bloqué par: ${written}`), ...more }
      const ticket = await readTicket(tree, PROTOTYPE)

      expect({ blockers: ticket.blockers, errors: ticket.errors }).toEqual({ blockers, errors: [] })
    })
  }

  test('a number borne by two tickets names neither', async () => {
    const tree = {
      ...replacing(PROTOTYPE, 'Bloqué par: 03, 02', 'Bloqué par: 02'),
      [`${CONTRACT_ISSUES}/02-twin.md`]: '# 02 — Twin\n\nType: wayfinder:task\nStatus: open\nBloqué par: —\n',
    }

    expect((await readTicket(tree, PROTOTYPE)).blockers).toEqual([unknown('02')])
  })
})

describe('a rule of the convention that a ticket breaks', () => {
  const cases: [string, string, string, string, string][] = [
    ['no H1', RESEARCH, '# 02 — Recherche A\n', '', RULES.ticketTitle],
    ['no Type line', TASK, 'Type: `wayfinder:task`\n', '', RULES.typeRequired],
    ['a type outside the five', TASK, '`wayfinder:task`', '`wayfinder:spike`', RULES.typeForm],
    ['a type without its prefix', TASK, '`wayfinder:task`', 'task', RULES.typeForm],
    ['an empty type', TASK, '`wayfinder:task`', '', RULES.typeForm],
    ['a suffix that is no mode', TASK, '`wayfinder:task`', '`wayfinder:task` (solo)', RULES.typeForm],
    ['research worked with a human', RESEARCH, '`wayfinder:research`', '`wayfinder:research` (HITL)', RULES.typeMode],
    ['a grilling left to the agent', GRILLING, '`wayfinder:grilling`', '`wayfinder:grilling` (AFK)', RULES.typeMode],
    ['a prototype left to the agent', PROTOTYPE, '`wayfinder:prototype`', '`wayfinder:prototype` (AFK)', RULES.typeMode],
    ['a decision left to the agent', TASK, '`wayfinder:task`', '`wayfinder:decision` (AFK)', RULES.typeMode],
    ['no Status line', TASK, 'Status: open\n', '', RULES.statusRequired],
    ['Status: in-progress, which the pane computes', TASK, 'Status: open', 'Status: in-progress', RULES.statusValue],
    ['Status: blocked, which the pane computes', TASK, 'Status: open', 'Status: blocked', RULES.statusValue],
    ['Status: closed (out of scope)', RESEARCH, 'Status: closed', 'Status: closed (out of scope)', RULES.statusValue],
    ['Status: claimed, of the setup template', TASK, 'Status: open', 'Status: claimed', RULES.statusValue],
    ['an empty status', TASK, 'Status: open', 'Status:', RULES.statusValue],
    ['no blocking line', TASK, 'Bloqué par: 03\n', '', RULES.blockersRequired],
    ['an empty blocking line', TASK, 'Bloqué par: 03', 'Bloqué par:', RULES.blockersRequired],
    ['another key for the blocking', TASK, 'Bloqué par: 03', 'Bloqué par: 03\nDépend de: 02', RULES.blockersKey],
    ['a blocker with its history', PROTOTYPE, '03, 02', '03, 02 (fermé)', RULES.blockerHistory],
    ['a blocker left empty', PROTOTYPE, '03, 02', '03, , 02', RULES.blockerList],
    ['a trailing comma', PROTOTYPE, '03, 02', '03, 02,', RULES.blockerList],
    ['another key for the claim', TASK, 'Status: open', 'Status: open\nClaimed by: Paul', RULES.claimKey],
    ['an empty claim', TASK, 'Status: open', 'Status: open\nRéclamé par:', RULES.claimValue],
    ['a key written twice', TASK, 'Status: open', 'Status: open\nStatus: closed', RULES.headerOnce],
    ['a key and its synonym', TASK, 'Bloqué par: 03', 'Bloqué par: 03\nBlocked by: 02', RULES.headerOnce],
  ]
  for (const [name, file, from, to, rule] of cases) {
    test(`${name}: ${rule}`, async () => {
      const map = await readMap(replacing(file, from, to))

      expect(ticketAt(map, file).errors).toEqual([{ file, rule }])
      expect(map.errors).toEqual([])
      expect(map.tickets.flatMap(ticket => (ticket.id === file ? [] : ticket.errors))).toEqual([])
    })
  }

  test('a ticket in error keeps its number and its title, and the map stays readable', async () => {
    const map = await readMap(replacing(GRILLING, 'Status: open', 'Status: in-progress'))
    const ticket = ticketAt(map, GRILLING)

    expect({ number: ticket.number, title: ticket.title }).toEqual({ number: 3, title: 'Grilling B' })
    expect(ticketAt(map, PROTOTYPE).blockers).toEqual([
      { kind: 'ticket', ticketId: GRILLING },
      { kind: 'ticket', ticketId: RESEARCH },
    ])
  })

  test('a ticket without an H1 is named by its file', async () => {
    const ticket = await readTicket(replacing(RESEARCH, '# 02 — Recherche A\n', ''), RESEARCH)

    expect(ticket.title).toBe('02-recherche-a.md')
  })

  test('every rule a ticket breaks is reported', async () => {
    const tree = { ...CONTRACT_TREE, [TASK]: 'No header at all.\n' }

    expect((await readTicket(tree, TASK)).errors.map(error => error.rule)).toEqual([
      RULES.ticketTitle,
      RULES.typeRequired,
      RULES.statusRequired,
      RULES.blockersRequired,
    ])
  })
})

describe('a rule of the convention that a map breaks', () => {
  const cases: [string, string, string, string][] = [
    ['no H1', '# Carte — sonde\n', '', RULES.mapTitle],
    ['no Not yet specified section', '## Not yet specified\n', '', RULES.mapNotYetSpecified],
    ['no Out of scope section', '## Out of scope\n', '## Hors périmètre\n', RULES.mapOutOfScope],
  ]
  for (const [name, from, to, rule] of cases) {
    test(`${name}: ${rule}`, async () => {
      const map = await readMap(replacing(CONTRACT_MAP, from, to))

      expect(map.errors).toEqual([{ file: CONTRACT_MAP, rule }])
      expect(map.tickets.length).toBe(4)
      expect(map.tickets.flatMap(ticket => ticket.errors)).toEqual([])
    })
  }

  test('a map without an H1 is named by its folder', async () => {
    const tracker = trackerOver(fakeFs(replacing(CONTRACT_MAP, '# Carte — sonde\n', '')))
    const maps = await tracker.listMaps()

    expect(isTrackerFailure(maps) ? [] : maps.map(summary => summary.ref.title)).toEqual([
      '.scratch/probe',
    ])
  })
})

describe('the cache of translated files', () => {
  test('a second reading reads no file again', async () => {
    const fs = fakeFs(CONTRACT_TREE)
    const tracker = trackerOver(fs)

    const first = await tracker.readMap(REF)
    const readOnce = fs.reads.length
    const second = await tracker.readMap(REF)

    expect(readOnce).toBe(5)
    expect(fs.reads.length).toBe(readOnce)
    expect(second).toEqual(first)
  })

  test('listing then reading a map reads each file once', async () => {
    const fs = fakeFs(CONTRACT_TREE)
    const tracker = trackerOver(fs)

    await tracker.listMaps()
    await tracker.readMap(REF)

    expect(fs.reads.length).toBe(5)
  })

  test('a file whose date changed is read again, alone', async () => {
    const fs = fakeFs(CONTRACT_TREE)
    const tracker = trackerOver(fs)
    await tracker.readMap(REF)
    fs.reads.length = 0

    fs.write(TASK, (CONTRACT_TREE[TASK] ?? '').replace('Status: open', 'Status: closed'))
    const map = await tracker.readMap(REF)

    expect(fs.reads).toEqual([`${ROOT}/${TASK}`])
    expect(isTrackerFailure(map) ? null : ticketAt(map, TASK).open).toBe(false)
  })

  test('a file whose size changed is read again, even at the same date', async () => {
    const fs = fakeFs(CONTRACT_TREE)
    const tracker = trackerOver(fs)
    await tracker.readMap(REF)
    fs.reads.length = 0

    fs.writeSilently(TASK, (CONTRACT_TREE[TASK] ?? '').replace('Status: open', 'Status: closed'))
    const map = await tracker.readMap(REF)

    expect(fs.reads).toEqual([`${ROOT}/${TASK}`])
    expect(isTrackerFailure(map) ? null : ticketAt(map, TASK).open).toBe(false)
  })

  test('a ticket file that appears or goes is seen at the next reading', async () => {
    const fs = fakeFs(CONTRACT_TREE)
    const tracker = trackerOver(fs)
    await tracker.readMap(REF)

    fs.remove(PROTOTYPE)
    fs.write(`${CONTRACT_ISSUES}/06-new.md`, '# 06 — New\n\nType: wayfinder:task\nStatus: open\nBloqué par: —\n')
    const map = await tracker.readMap(REF)

    expect(isTrackerFailure(map) ? [] : map.tickets.map(ticket => ticket.number)).toEqual([2, 3, 4, 6])
  })

  test('two trackers share nothing', async () => {
    const fs = fakeFs(CONTRACT_TREE)

    await trackerOver(fs).readMap(REF)
    await trackerOver(fs).readMap(REF)

    expect(fs.reads.length).toBe(10)
  })
})

describe('a map that can no longer be read', () => {
  test('a map file that is gone is a failure, with the exact message', async () => {
    const fs = fakeFs(CONTRACT_TREE)
    fs.remove(CONTRACT_MAP)

    expect(await trackerOver(fs).readMap(REF)).toEqual({
      kind: 'unreachable',
      message: `wayfinder-pane: $.fs.stat(${ROOT}/${CONTRACT_MAP}) failed: ENOENT`,
    })
  })

  test('a map file that lost its label is a failure that says so', async () => {
    const tree = replacing(CONTRACT_MAP, 'Label: `wayfinder:map`\n', '')

    expect(await trackerOver(fakeFs(tree)).readMap(REF)).toEqual({
      kind: 'unreachable',
      message: `${CONTRACT_MAP} is no longer a wayfinder map: it has no \`Label: wayfinder:map\` line.`,
    })
  })
})

describe('a tracker without a root', () => {
  test('reads paths relative to the working directory', async () => {
    const fs = fakeFs(CONTRACT_TREE, '')
    const tracker = createLocalMarkdownTracker({ fs, run: noGitRepository().run, root: '' })

    const maps = await tracker.listMaps()

    expect(isTrackerFailure(maps) ? [] : maps.map(summary => summary.ref)).toEqual([REF])
    expect(fs.lists[0]).toBe('.')
  })
})
