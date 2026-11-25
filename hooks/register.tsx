import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import { drawPane, type PaneActions } from './pane/drawing'
import { load, type PaneIo } from './pane/loading'

const PANE = 'maps'
const TITLE = 'Wayfinder'
const COMMAND = 'wayfinder-pane'

// Bump the tag when `PaneView` changes: it declines what an earlier version
// stored, which outlives a reload.
const viewAtom = atom({ plugin: 'wayfinder-pane', key: 'view' } as const, { kind: 'unread' }, {
  shape: 'view-1',
})
const unfoldedAtom = atom({ plugin: 'wayfinder-pane', key: 'unfolded' } as const, {})
const isClosedAtom = atom({ plugin: 'wayfinder-pane', key: 'isClosed' } as const, false)

// `claude plugin validate` wants `$` spelled `$.noun.event(...)` where it is
// called, never handed to a function: each hook that loads the view builds
// its own `PaneIo`, the same in every one.
export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const io: PaneIo = {
      root: () => $.session.root(),
      files: {
        exists: path => $.fs.exists(path),
        read: path => $.fs.read(path),
        list: async path => [...(await $.fs.list(path))],
        stat: path => $.fs.stat(path),
      },
      run: (argv, init) => $.process.run(argv, init),
      now: () => Date.now(),
      stored: key => $.store.get(key),
      store: (key, value) => $.store.set(key, value),
      view: () => read($, viewAtom),
      show: view => update($, viewAtom, () => view),
    }

    await $.command.register({
      name: COMMAND,
      description: 'Open the Wayfinder pane',
    })

    // A reload runs this again: a pane the person closed stays closed.
    if (!(await read($, isClosedAtom))) {
      const view = await load(io)
      if (view.kind !== 'no-map') void $.ui.open({ id: PANE, title: TITLE })
    }

    return next(e)
  })

  on('command.run', { command: COMMAND }, async $ => {
    const io: PaneIo = {
      root: () => $.session.root(),
      files: {
        exists: path => $.fs.exists(path),
        read: path => $.fs.read(path),
        list: async path => [...(await $.fs.list(path))],
        stat: path => $.fs.stat(path),
      },
      run: (argv, init) => $.process.run(argv, init),
      now: () => Date.now(),
      stored: key => $.store.get(key),
      store: (key, value) => $.store.set(key, value),
      view: () => read($, viewAtom),
      show: view => update($, viewAtom, () => view),
    }

    await update($, isClosedAtom, () => false)
    await load(io, { isForced: true })
    await $.ui.open({ id: PANE, title: TITLE })

    return { text: 'Wayfinder pane opened.' }
  })

  on('ui.close', { id: PANE }, async ($, e, next) => {
    if (e.origin.kind === 'person') await update($, isClosedAtom, () => true)

    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    if (e.surface !== 'desktop') {
      const { Text } = $.ui.resolve(e)

      return <Text dimColor>Wayfinder draws in the desktop app only.</Text>
    }

    const io: PaneIo = {
      root: () => $.session.root(),
      files: {
        exists: path => $.fs.exists(path),
        read: path => $.fs.read(path),
        list: async path => [...(await $.fs.list(path))],
        stat: path => $.fs.stat(path),
      },
      run: (argv, init) => $.process.run(argv, init),
      now: () => Date.now(),
      stored: key => $.store.get(key),
      store: (key, value) => $.store.set(key, value),
      view: () => read($, viewAtom),
      show: view => update($, viewAtom, () => view),
    }
    const act: PaneActions = {
      refresh: () => load(io, { isForced: true }),
      select: mapId => load(io, { pick: mapId }),
      toggle: section =>
        update($, unfoldedAtom, unfolded => ({ ...unfolded, [section]: !unfolded[section] })),
      // Launching a session comes with the launch ticket: the buttons are drawn, not wired.
      next: () => $.ui.toast('Wayfinder: "Next" is not wired yet.'),
      start: () => $.ui.toast('Wayfinder: "Start" is not wired yet.'),
    }

    return drawPane($.ui.resolve(e), act, await read($, viewAtom), await read($, unfoldedAtom))
  })
}
