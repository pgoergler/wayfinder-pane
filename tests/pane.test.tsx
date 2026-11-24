import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'wayfinder-pane',
  component: 'Pane',
  requestId: 'maps',
  surface: 'desktop',
  props: {
    title: 'Wayfinder',
    isFocused: false,
    bodyColumns: 67,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 20 },
    view: {},
  },
} as const

test('/wayfinder-pane opens the Wayfinder pane', async ($, on) => {
  const opened: unknown[] = []
  on('command.register', () => ({ value: { command: 'wayfinder-pane' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.open', (_, e) => {
    opened.push(e)

    return { value: { isPlaced: true } }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(opened.length).toBe(0)

  await $.command.run({
    command: 'wayfinder-pane',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  expect(opened).toEqual([{ id: 'maps', title: 'Wayfinder' }])
})

test('the pane says there is no map', async $ => {
  const ui = await $.ui.mount(PANE)

  expect((await ui.find({ type: 'Text' }))?.text).toBe('No map')
  await ui.unmount()
})
