import type { On } from 'claude-code'
import { mock, type Engine, type MockClock } from 'claude-code/testing'
import { fakeFs, noGitRepository, ROOT, type FakeFs, type FakeGit, type Tree } from './fake-fs'
import type { FakeGh } from './fake-gh'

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
  /** Every `$.ui.close` so far. */
  closed: unknown[]
  /** Every toast so far. */
  toasts: string[]
  /** The plugin's store, as it stands. */
  store: Map<string, unknown>
  /** The engine's clock: it moves only when the test moves it. */
  clock: MockClock
  /** Whether a surface draws the pane once opened; a test turns it off. */
  surface: { isAttached: boolean }
  /** Every line the mod wrote to the session's log. */
  logs: string[]
  /** Every link handed to `open`, in order. */
  links: string[]
  /** Every text handed to `pbcopy`, in order. */
  copied: string[]
  /** The environment each `pbcopy` was run with, in order. */
  copyEnvs: unknown[]
}

/** Where the clock of a test starts: 2026-11-25, 14:02:11 on the machine. */
export const START = new Date(2026, 10, 25, 14, 2, 11).getTime()

interface World {
  git?: FakeGit
  /** `gh`, for a repository whose tracker is GitHub. */
  gh?: FakeGh
  stored?: Record<string, unknown>
  /** What `open` answers; it opens the link (exit 0) unless given. */
  open?: () => Promise<{ exitCode: number; stdout: string; stderr: string }>
  /** What `pbcopy` answers; it copies (exit 0) unless given. */
  copy?: () => Promise<{ exitCode: number; stdout: string; stderr: string }>
}

const answered = <T>(reading: Promise<T>): Promise<{ value: T } | { deny: string }> =>
  reading.then(
    value => ({ value }),
    (error: Error) => ({ deny: error.message }),
  )

/**
 * Stands for the engine under the mod: the folder of the session is `ROOT`,
 * holding `tree`; `git` answers as outside a repository unless given, `gh`
 * as given; the store holds `stored`; the clock stands at `START`. A path the tree lacks is refused as the app refuses it.
 */
export const repository = (
  on: On,
  tree: Tree,
  {
    git = noGitRepository(),
    gh,
    stored = {},
    open = async () => ({ exitCode: 0, stdout: '', stderr: '' }),
    copy = async () => ({ exitCode: 0, stdout: '', stderr: '' }),
  }: World = {},
): Repository => {
  const fs = fakeFs(tree)
  const opened: unknown[] = []
  const closed: unknown[] = []
  const toasts: string[] = []
  const logs: string[] = []
  const links: string[] = []
  const copied: string[] = []
  const copyEnvs: unknown[] = []
  const clock = mock.clock(on, { now: START })
  const surface = { isAttached: true }
  let isOpen = false

  on('command.register', () => ({ value: { command: 'wayfinder-pane' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: ROOT }))
  on('session.attach', (_, e) => ({ clientId: e.clientId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('ui.open', (_, e) => {
    opened.push(e)
    isOpen = true

    return {
      value: surface.isAttached ? { isPlaced: true } : { isPlaced: false, reason: 'no-surface' },
    }
  })
  on('ui.close', (_, e) => {
    closed.push({ id: e.id, origin: e.origin })
    isOpen = false

    return { value: undefined }
  })
  on('ui.panes', () => ({
    value: isOpen
      ? [
          {
            id: PANE.requestId,
            title: PANE.props.title,
            isShown: surface.isAttached,
            isFocused: false,
            isPlaced: surface.isAttached,
          },
        ]
      : [],
  }))
  on('ui.log', (_, e) => {
    logs.push(e.text)

    return { value: undefined }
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
    (e.argv[0] === 'open'
      ? (links.push(String(e.argv[1])), open())
      : e.argv[0] === 'pbcopy'
        ? (copied.push(String(e.init?.stdin)), copyEnvs.push(e.init?.env), copy())
        : (e.argv[0] === 'gh' && gh !== undefined ? gh : git).run(e.argv, e.init)
    ).then(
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

  return { fs, opened, closed, toasts, store, clock, surface, logs, links, copied, copyEnvs }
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

export const attachSurface = ($: Engine) =>
  $.session.attach({ surface: 'desktop', clientId: 'desktop:default' })

export const completeTurn = ($: Engine, agentId?: string) =>
  $.turn.complete({
    reason: 'answer',
    answer: 'Done.',
    durationMs: 1200,
    isAborted: false,
    turnId: 'turn-1',
    ...(agentId === undefined ? {} : { agentId }),
  })
