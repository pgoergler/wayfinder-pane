import { describe, expect, test } from 'claude-code/testing'
import type { Ticket, WayfinderMap } from '../hooks/domain/model'
import {
  LAUNCH_DELAY_MS,
  launchCommand,
  launchLink,
  launchStatus,
  PASTE_HINT,
} from '../hooks/pane/launching'
import { ROOT, type Tree } from './fake-fs'
import { CONTRACT_ISSUES, CONTRACT_MAP, CONTRACT_TREE } from './fixtures/contract-map'
import { PANE, repository, startSession } from './pane-kit'

const TICKET_03 = `${CONTRACT_ISSUES}/03-grilling-b.md`
const TICKET_04 = `${CONTRACT_ISSUES}/04-tache-c.md`
const START_03 = `start-${TICKET_03}`

const ticket03 = (claim: string) =>
  `# 03 — Grilling B\n\nType: \`wayfinder:grilling\`\nStatus: open\n${claim}Bloqué par: 02\n\n## Question\n\nB ?\n`

/** The contract scenario with its claim lifted: ticket 03 is ready. */
const READY_TREE: Tree = { ...CONTRACT_TREE, [TICKET_03]: ticket03('') }
const CLAIMED_03 = ticket03('Réclamé par: une session\n')
const CLAIMED_04 =
  '# 04 — Tâche C\n\nType: `wayfinder:task`\nStatus: open\nRéclamé par: une session\nBloqué par: 03\n\n## Question\n\nC.\n'

const STARTING = { type: 'Text', text: 'starting…' }
const FAILED = { type: 'Text', text: 'not claimed after 5 min' }

const SESSION_LINK = `claude://code/new?folder=${encodeURIComponent(ROOT)}`

describe('the command and the link of a launch', () => {
  test('"Next" copies the command of the map and opens a session with no prompt, in the folder of this one', async ($, on) => {
    const { links, copied, toasts } = repository(on, READY_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: 'next' })

    expect(copied).toEqual(['/wayfinder .scratch/probe/MAP.md'])
    expect(links).toEqual(['claude://code/new?folder=%2Frepo'])
    expect(toasts).toEqual([PASTE_HINT])
    await ui.unmount()
  })

  test('"Start" adds the ticket to the command', async ($, on) => {
    const { links, copied } = repository(on, READY_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: START_03 })

    expect(copied).toEqual(['/wayfinder .scratch/probe/MAP.md .scratch/probe/issues/03-grilling-b.md'])
    expect(links).toEqual([SESSION_LINK])
    await ui.unmount()
  })

  test('the command is copied under a UTF-8 locale, so that accents survive', async ($, on) => {
    const { copyEnvs } = repository(on, READY_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: 'next' })

    expect(copyEnvs).toEqual([{ LC_CTYPE: 'UTF-8' }])
    await ui.unmount()
  })

  test('a command that was not copied says why, opens nothing and is not waited for', async ($, on) => {
    const { links, toasts } = repository(on, READY_TREE, {
      copy: async () => ({ exitCode: 1, stdout: '', stderr: 'pbcopy: no pasteboard\n' }),
    })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: START_03 })

    expect(toasts).toEqual(['Wayfinder: the command was not copied (pbcopy exited 1): pbcopy: no pasteboard'])
    expect(links).toEqual([])
    expect(await ui.find(STARTING)).toBeUndefined()
    await ui.unmount()
  })

  test('the link carries no prompt unless given one', () => {
    expect(launchLink('/Users/zoé/Mes projets')).toBe('claude://code/new?folder=%2FUsers%2Fzo%C3%A9%2FMes%20projets')
  })

  test('accents, spaces and quotes are encoded, in a prompt as in the folder', () => {
    expect(launchLink('/Users/zoé/Mes projets', 'Fix « carte »/MAP.md a&b=c.md')).toBe(
      'claude://code/new?q=Fix%20%C2%AB%20carte%20%C2%BB%2FMAP.md%20a%26b%3Dc.md&folder=%2FUsers%2Fzo%C3%A9%2FMes%20projets',
    )
  })

  test('a GitHub map and its ticket are named by their URLs', () => {
    const ticket = { id: 'https://github.com/o/r/issues/3' } as Ticket
    const map = {
      ref: { id: '1', title: 'Map', location: 'https://github.com/o/r/issues/1' },
    } as WayfinderMap

    expect(launchCommand('github', map)).toBe('/wayfinder https://github.com/o/r/issues/1')
    expect(launchCommand('github', map, ticket)).toBe(
      '/wayfinder https://github.com/o/r/issues/1 https://github.com/o/r/issues/3',
    )
  })

  test('a link that does not open says so, and nothing is waited for', async ($, on) => {
    const { toasts } = repository(on, READY_TREE, {
      open: async () => ({ exitCode: 1, stdout: '', stderr: 'No application knows how to open URL\n' }),
    })
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: START_03 })

    expect(toasts).toEqual([
      PASTE_HINT,
      'Wayfinder: the session link did not open (open exited 1): No application knows how to open URL',
    ])
    expect(await ui.find(STARTING)).toBeUndefined()
    await ui.unmount()
  })
})

describe('waiting for the claim', () => {
  test('"starting…" takes the place of the hint, until the tracker shows the claim', async ($, on) => {
    const { fs, clock } = repository(on, READY_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)
    expect(await ui.find(STARTING)).toBeUndefined()

    await ui.press({ key: START_03 })
    expect(await ui.find(STARTING)).toBeDefined()
    expect(await ui.find({ type: 'Text', text: 'HITL' })).toBeUndefined()

    fs.write(TICKET_03, CLAIMED_03)
    await clock.advance(5_000)

    expect(await ui.find(STARTING)).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: 'une session' })).toBeDefined()
    await ui.unmount()
  })

  test('unclaimed after 5 minutes, the ticket is ready again and says so in red', async ($, on) => {
    const { clock } = repository(on, READY_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: START_03 })

    await clock.advance(LAUNCH_DELAY_MS - 5_000)
    expect(await ui.find(STARTING)).toBeDefined()
    expect(await ui.find(FAILED)).toBeUndefined()

    await clock.advance(5_000)
    expect(await ui.find(STARTING)).toBeUndefined()
    expect((await ui.find(FAILED))?.props.color).toBe('error')
    expect((await ui.findAll({ type: 'Button' })).map(button => button.key)).toContain(START_03)
    await ui.unmount()
  })

  test('the failure stays until "Refresh", or a claim that came late', async ($, on) => {
    const { fs, clock } = repository(on, READY_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: START_03 })
    await clock.advance(LAUNCH_DELAY_MS + 60_000)
    expect(await ui.find(FAILED)).toBeDefined()

    await ui.press({ key: 'refresh' })
    expect(await ui.find(FAILED)).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: 'HITL' })).toBeDefined()

    await ui.press({ key: START_03 })
    await clock.advance(LAUNCH_DELAY_MS)
    expect(await ui.find(FAILED)).toBeDefined()
    fs.write(TICKET_03, CLAIMED_03)
    await clock.advance(5_000)
    expect(await ui.find(FAILED)).toBeUndefined()
    await ui.unmount()
  })

  test('pressed again while starting, it copies and opens again and the delay starts over', async ($, on) => {
    const { clock, links, copied } = repository(on, READY_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: START_03 })
    await clock.advance(LAUNCH_DELAY_MS - 5_000)

    await ui.press({ key: START_03 })
    expect(copied).toEqual([`/wayfinder ${CONTRACT_MAP} ${TICKET_03}`, `/wayfinder ${CONTRACT_MAP} ${TICKET_03}`])
    expect(links).toEqual([SESSION_LINK, SESSION_LINK])

    await clock.advance(LAUNCH_DELAY_MS - 5_000)
    expect(await ui.find(STARTING)).toBeDefined()
    await clock.advance(5_000)
    expect(await ui.find(FAILED)).toBeDefined()
    await ui.unmount()
  })

  test('"Next" waits for a new claim: one already there does not count', async ($, on) => {
    const { fs, clock } = repository(on, CONTRACT_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: 'next' })
    await clock.advance(5_000)
    expect(await ui.find(STARTING)).toBeDefined()

    fs.write(TICKET_04, CLAIMED_04)
    await clock.advance(5_000)
    expect(await ui.find(STARTING)).toBeUndefined()
    expect((await ui.findAll({ type: 'Button' })).map(button => button.key)).toContain('next')
    await ui.unmount()
  })

  test('"Next" unclaimed after 5 minutes says so next to the button', async ($, on) => {
    const { clock } = repository(on, CONTRACT_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: 'next' })
    await clock.advance(LAUNCH_DELAY_MS)

    expect(await ui.find(FAILED)).toBeDefined()
    await ui.unmount()
  })
})

describe('where a launch stands', () => {
  const ticket = (id: string, claimant: string | null, open = true) =>
    ({ id, open, claimant, errors: [] }) as unknown as Ticket
  const map = (...tickets: Ticket[]) => ({ ref: { id: 'm' }, tickets }) as unknown as WayfinderMap
  const launched = { at: 1_000, waiting: ['a'] }

  const cases = [
    ['no launch', undefined, map(ticket('a', null)), 2_000, null],
    ['just pressed', launched, map(ticket('a', null)), 1_000, 'starting'],
    ['a moment before the delay', launched, map(ticket('a', null)), 1_000 + LAUNCH_DELAY_MS - 1, 'starting'],
    ['at the delay', launched, map(ticket('a', null)), 1_000 + LAUNCH_DELAY_MS, 'failed'],
    ['claimed', launched, map(ticket('a', 'x')), 2_000, null],
    ['claimed after the delay', launched, map(ticket('a', 'x')), 1_000 + 2 * LAUNCH_DELAY_MS, null],
    ['closed without a claim', launched, map(ticket('a', null, false)), 2_000, null],
    ['gone from the map', launched, map(ticket('b', null)), 2_000, null],
    ['another ticket claimed', launched, map(ticket('a', null), ticket('b', 'x')), 2_000, 'starting'],
  ] as const

  for (const [name, launch, read, now, status] of cases) {
    test(name, () => {
      expect(launchStatus(launch, read, now)).toBe(status)
    })
  }
})
