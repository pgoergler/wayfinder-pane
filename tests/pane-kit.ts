import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { fakeFs, noGitRepository, ROOT, type FakeFs, type FakeGit, type Tree } from './fake-fs'

/** The pane as the desktop app asks for it. */
export const PANE = {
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

export interface Repository {
  fs: FakeFs
  /** Every `$.ui.open` so far. */
  opened: unknown[]
  /** Every toast so far. */
  toasts: string[]
  /** The plugin's store, as it stands. */
  store: Map<string, unknown>
}

const answered = <T>(reading: Promise<T>): Promise<{ value: T } | { deny: string }> =>
  reading.then(
    value => ({ value }),
    (error: Error) => ({ deny: error.message }),
  )

/**
 * Stands for the engine under the mod: the folder of the session is `ROOT`,
 * holding `tree`; `git` answers as outside a repository unless given; the
 * store holds `stored`. A path the tree lacks is refused as the app refuses it.
 */
export const repository = (
  on: On,
  tree: Tree,
  { git = noGitRepository(), stored = {} }: { git?: FakeGit; stored?: Record<string, unknown> } = {},
): Repository => {
  const fs = fakeFs(tree)
  const opened: unknown[] = []
  const toasts: string[] = []

  on('command.register', () => ({ value: { command: 'wayfinder-pane' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: ROOT }))
  on('ui.open', (_, e) => {
    opened.push(e)

    return { value: { isPlaced: true } }
  })
  on('ui.toast', (_, e) => {
    toasts.push(e.text)

    return { value: undefined }
  })
  on('fs.read', (_, e) => answered(fs.read(e.path)))
  on('fs.list', (_, e) => answered(fs.list(e.path)))
  on('fs.stat', (_, e) => answered(fs.stat(e.path)))
  on('fs.exists', async (_, e) => ({
    value: await fs.stat(e.path).then(
      () => true,
      () => false,
    ),
  }))
  on('process.run', (_, e) =>
    git.run(e.argv, e.init).then(
      result => ({ value: { ...result, isStdoutTruncated: false, isStderrTruncated: false } }),
      (error: Error) => ({ deny: error.message }),
    ),
  )
  const store = new Map(Object.entries(stored))
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)

    return { value: undefined }
  })

  return { fs, opened, toasts, store }
}

export const startSession = ($: Engine) =>
  $.session.start({ cwd: ROOT, surface: 'desktop', isInteractive: true })

export const runCommand = ($: Engine) =>
  $.command.run({
    command: 'wayfinder-pane',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })
