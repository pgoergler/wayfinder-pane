import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import { copyCommand, type CopyIo } from './pane/copying'
import { drawPane, type PaneActions } from './pane/drawing'
import { fix } from './pane/fixing'
import { launch, withoutFailed, type LaunchIo } from './pane/launching'
import { load } from './pane/loading'
import { onSessionEvent, onTick, refreshNow, type RefreshIo } from './pane/refreshing'
import { TICK_MS } from './pane/rhythm'

const PANE = 'maps'
const TITLE = 'Wayfinder'
const COMMAND = 'wayfinder-pane'

// Bump the tag when `PaneView` changes: it declines what an earlier version
// stored, which outlives a reload.
const viewAtom = atom({ plugin: 'wayfinder-pane', key: 'view' } as const, { kind: 'unread' }, {
  shape: 'view-2',
})
const pulseAtom = atom({ plugin: 'wayfinder-pane', key: 'pulse' } as const, {
  at: 0,
  periodMs: null,
})
const launchesAtom = atom({ plugin: 'wayfinder-pane', key: 'launches' } as const, {})
const unfoldedAtom = atom({ plugin: 'wayfinder-pane', key: 'unfolded' } as const, {})
const isClosedAtom = atom({ plugin: 'wayfinder-pane', key: 'isClosed' } as const, false)

// `claude plugin validate` wants `$` spelled `$.noun.event(...)` where it is
// called, never handed to a function: each hook that reads the tracker builds
// its own `RefreshIo`, the same in every one.
export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const io: RefreshIo = {
      root: () => $.session.root(),
      files: {
        exists: path => $.fs.exists(path),
        read: path => $.fs.read(path),
        list: async path => [...(await $.fs.list(path))],
        stat: path => $.fs.stat(path),
      },
      run: (argv, init) => $.process.run(argv, init),
      now: () => $.clock.now(),
      stored: key => $.store.get(key),
      store: (key, value) => $.store.set(key, value),
      view: () => read($, viewAtom),
      show: view => update($, viewAtom, () => view),
      beat: pulse => update($, pulseAtom, () => pulse),
      keep: change => update($, launchesAtom, change),
      isClosed: () => read($, isClosedAtom),
      seat: async () => {
        const pane = (await $.ui.panes()).find(open => open.id === PANE)

        return pane === undefined ? 'absent' : pane.isPlaced ? 'drawn' : 'undrawn'
      },
      open: () => $.ui.open({ id: PANE, title: TITLE }),
      report: message => $.ui.log(message),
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

    // The only way to see what other sessions write. It stops at a reload,
    // which runs this hook again.
    $.clock.every(TICK_MS, () => void onTick(io))

    return next(e)
  })

  on('command.run', { command: COMMAND }, async $ => {
    const io: RefreshIo = {
      root: () => $.session.root(),
      files: {
        exists: path => $.fs.exists(path),
        read: path => $.fs.read(path),
        list: async path => [...(await $.fs.list(path))],
        stat: path => $.fs.stat(path),
      },
      run: (argv, init) => $.process.run(argv, init),
      now: () => $.clock.now(),
      stored: key => $.store.get(key),
      store: (key, value) => $.store.set(key, value),
      view: () => read($, viewAtom),
      show: view => update($, viewAtom, () => view),
      beat: pulse => update($, pulseAtom, () => pulse),
      keep: change => update($, launchesAtom, change),
      isClosed: () => read($, isClosedAtom),
      seat: async () => {
        const pane = (await $.ui.panes()).find(open => open.id === PANE)

        return pane === undefined ? 'absent' : pane.isPlaced ? 'drawn' : 'undrawn'
      },
      open: () => $.ui.open({ id: PANE, title: TITLE }),
      report: message => $.ui.log(message),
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

  // A surface comes back: it catches up on what the timer skipped meanwhile.
  on('session.attach', async ($, e, next) => {
    const io: RefreshIo = {
      root: () => $.session.root(),
      files: {
        exists: path => $.fs.exists(path),
        read: path => $.fs.read(path),
        list: async path => [...(await $.fs.list(path))],
        stat: path => $.fs.stat(path),
      },
      run: (argv, init) => $.process.run(argv, init),
      now: () => $.clock.now(),
      stored: key => $.store.get(key),
      store: (key, value) => $.store.set(key, value),
      view: () => read($, viewAtom),
      show: view => update($, viewAtom, () => view),
      beat: pulse => update($, pulseAtom, () => pulse),
      keep: change => update($, launchesAtom, change),
      isClosed: () => read($, isClosedAtom),
      seat: async () => {
        const pane = (await $.ui.panes()).find(open => open.id === PANE)

        return pane === undefined ? 'absent' : pane.isPlaced ? 'drawn' : 'undrawn'
      },
      open: () => $.ui.open({ id: PANE, title: TITLE }),
      report: message => $.ui.log(message),
    }

    const attached = await next(e)
    await onSessionEvent(io)

    return attached
  })

  // The turn of this session is what most often wrote to the tracker. A
  // subagent's turn ends inside it and is not waited for.
  on('turn.complete', async ($, e, next) => {
    const io: RefreshIo = {
      root: () => $.session.root(),
      files: {
        exists: path => $.fs.exists(path),
        read: path => $.fs.read(path),
        list: async path => [...(await $.fs.list(path))],
        stat: path => $.fs.stat(path),
      },
      run: (argv, init) => $.process.run(argv, init),
      now: () => $.clock.now(),
      stored: key => $.store.get(key),
      store: (key, value) => $.store.set(key, value),
      view: () => read($, viewAtom),
      show: view => update($, viewAtom, () => view),
      beat: pulse => update($, pulseAtom, () => pulse),
      keep: change => update($, launchesAtom, change),
      isClosed: () => read($, isClosedAtom),
      seat: async () => {
        const pane = (await $.ui.panes()).find(open => open.id === PANE)

        return pane === undefined ? 'absent' : pane.isPlaced ? 'drawn' : 'undrawn'
      },
      open: () => $.ui.open({ id: PANE, title: TITLE }),
      report: message => $.ui.log(message),
    }

    const completed = await next(e)
    if (e.agentId === undefined) await onSessionEvent(io)

    return completed
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    if (e.surface !== 'desktop') {
      const { Text } = $.ui.resolve(e)

      return <Text dimColor>Wayfinder draws in the desktop app only.</Text>
    }

    const io: RefreshIo = {
      root: () => $.session.root(),
      files: {
        exists: path => $.fs.exists(path),
        read: path => $.fs.read(path),
        list: async path => [...(await $.fs.list(path))],
        stat: path => $.fs.stat(path),
      },
      run: (argv, init) => $.process.run(argv, init),
      now: () => $.clock.now(),
      stored: key => $.store.get(key),
      store: (key, value) => $.store.set(key, value),
      view: () => read($, viewAtom),
      show: view => update($, viewAtom, () => view),
      beat: pulse => update($, pulseAtom, () => pulse),
      keep: change => update($, launchesAtom, change),
      isClosed: () => read($, isClosedAtom),
      seat: async () => {
        const pane = (await $.ui.panes()).find(open => open.id === PANE)

        return pane === undefined ? 'absent' : pane.isPlaced ? 'drawn' : 'undrawn'
      },
      open: () => $.ui.open({ id: PANE, title: TITLE }),
      report: message => $.ui.log(message),
    }
    // Without a UTF-8 locale `pbcopy` reads its input as MacRoman: accents break.
    const clipboard: CopyIo = {
      pipe: text => $.process.run(['pbcopy'], { stdin: text, env: { LC_CTYPE: 'UTF-8' } }),
      say: message => $.ui.toast(message),
    }
    const launching: LaunchIo = {
      root: io.root,
      run: io.run,
      now: io.now,
      keep: io.keep,
      warn: message => $.ui.toast(message),
      clipboard,
    }
    const act: PaneActions = {
      // "Refresh" also clears the message of a launch that failed.
      refresh: async () => {
        const now = await $.clock.now()
        await update($, launchesAtom, launches => withoutFailed(launches, now))
        await refreshNow(io)
      },
      select: mapId => load(io, { pick: mapId }),
      toggle: section =>
        update($, unfoldedAtom, unfolded => ({ ...unfolded, [section]: !unfolded[section] })),
      next: (tracker, map) => launch(launching, tracker, map),
      start: (tracker, map, ticket) => launch(launching, tracker, map, ticket),
      fix: map => fix(launching, map),
      copy: command => copyCommand(clipboard, command),
      // A close of the plugin's own reaches no `ui.close` hook of its own: it
      // keeps the pane closed itself, as a close by the person does.
      close: async () => {
        await update($, isClosedAtom, () => true)
        await $.ui.close({ id: PANE })
      },
    }

    return drawPane($.ui.resolve(e), act, await read($, viewAtom), await read($, unfoldedAtom), {
      pulse: await read($, pulseAtom),
      launches: await read($, launchesAtom),
      now: await $.clock.now(),
    })
  })
}
