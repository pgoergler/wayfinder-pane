import { describe, expect, test } from 'claude-code/testing'
import { CONTRACT_TREE } from './fixtures/contract-map'
import { attachSurface, completeTurn, PANE, repository, runCommand, startSession } from './pane-kit'

const OPENED = [{ id: 'maps', title: 'Wayfinder' }]

// The cross of the desktop app's tab closes no mod pane (seen on app
// 6.28899.6): "Close", drawn by the pane, is the way to close it there.
describe('"Close" closes the pane', () => {
  test('a press closes the pane', async ($, on) => {
    const { closed } = repository(on, CONTRACT_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)

    await ui.press({ key: 'close' })

    expect(closed).toEqual([{ id: 'maps', origin: { kind: 'plugin' } }])
    await ui.unmount()
  })

  test('the pane it closed stays closed: no timer, no event reads or opens it', async ($, on) => {
    const { fs, opened, clock } = repository(on, CONTRACT_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'close' })
    await ui.unmount()
    const reads = fs.lists.length
    opened.length = 0

    await clock.advance(120_000)
    await completeTurn($)
    await attachSurface($)

    expect(fs.lists.length).toBe(reads)
    expect(opened).toEqual([])
  })

  test('the command opens again the pane it closed', async ($, on) => {
    const { opened } = repository(on, CONTRACT_TREE)
    await startSession($)
    const ui = await $.ui.mount(PANE)
    await ui.press({ key: 'close' })
    await ui.unmount()
    opened.length = 0

    await runCommand($)

    expect(opened).toEqual(OPENED)
  })

  test('a screen without a map offers it too', async ($, on) => {
    repository(on, {})
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
    const ui = await $.ui.mount(PANE)

    expect(await ui.find({ type: 'Button', key: 'close' })).toBeDefined()
    await ui.unmount()
  })
})
