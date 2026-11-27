import type {
  FileEntry,
  FileStamp,
  LocalFiles,
  RunProcess,
} from '../hooks/local-markdown/tracker'

/** A tree in memory: the content of each file, by its path under the root. */
export type Tree = Record<string, string>

export const ROOT = '/repo'

const PLUGIN = 'wayfinder-pane'
const FIRST_MTIME = 1795562582506.5276

const byteLength = (text: string): number => {
  let bytes = 0
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4
  }

  return bytes
}

/**
 * The rejection of the real `$.fs`, as recorded in the app: an `Error` named
 * `HooksError`, without a `code`, its code readable in the message only.
 */
const rejection = (method: string, path: string, code: string): Error => {
  const error = new Error(`${PLUGIN}: $.fs.${method}(${path}) failed: ${code}`)
  error.name = 'HooksError'

  return error
}

export interface FakeFs extends LocalFiles {
  /** Every path read so far, in order. */
  reads: string[]
  /** Every directory listed so far, in order. */
  lists: string[]
  /** Writes a file under the root, with a later `mtimeMs`. */
  write(path: string, content: string): void
  /** Replaces a content without touching `mtimeMs`. */
  writeSilently(path: string, content: string): void
  remove(path: string): void
}

/**
 * A fake `$.fs` over a tree in memory, shaped as the real one answers:
 * `list` sorted by name, one level, a directory with `size` and `mtimeMs` 0 ;
 * `stat` of a directory with `size` 96 ; a fractional `mtimeMs`.
 */
export const fakeFs = (tree: Tree, root = ROOT): FakeFs => {
  const files = new Map<string, { content: string; mtimeMs: number }>()
  let clock = FIRST_MTIME

  const absolute = (path: string): string => (root === '' ? path : `${root}/${path}`)
  const put = (path: string, content: string): void => {
    clock += 1000
    files.set(absolute(path), { content, mtimeMs: clock })
  }
  for (const [path, content] of Object.entries(tree)) put(path, content)

  /** `.` is the working directory: every relative path is under it. */
  const under = (path: string): string => (path === '.' ? '' : `${path}/`)
  const isDirectory = (path: string): boolean =>
    [...files.keys()].some(file => file.startsWith(under(path)))

  const reads: string[] = []
  const lists: string[] = []

  return {
    reads,
    lists,
    write: put,
    writeSilently: (path, content) => {
      const file = files.get(absolute(path))
      if (file === undefined) throw new Error(`no such fake file: ${path}`)
      file.content = content
    },
    remove: path => {
      files.delete(absolute(path))
    },

    read: async path => {
      reads.push(path)
      const file = files.get(path)
      if (file !== undefined) return file.content
      throw rejection('read', path, isDirectory(path) ? 'EISDIR' : 'ENOENT')
    },

    list: async path => {
      lists.push(path)
      if (files.has(path)) throw rejection('list', path, 'ENOTDIR')
      if (!isDirectory(path)) throw rejection('list', path, 'ENOENT')

      const entries = new Map<string, FileEntry>()
      for (const [file, { content, mtimeMs }] of files) {
        if (!file.startsWith(under(path))) continue
        const [name = '', ...deeper] = file.slice(under(path).length).split('/')
        entries.set(
          name,
          deeper.length > 0
            ? { name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false }
            : { name, kind: 'file', size: byteLength(content), mtimeMs, isLink: false },
        )
      }

      return [...entries.values()].sort((a, b) => (a.name < b.name ? -1 : 1))
    },

    stat: async (path): Promise<FileStamp> => {
      const file = files.get(path)
      if (file !== undefined) {
        return {
          kind: 'file',
          size: byteLength(file.content),
          mtimeMs: file.mtimeMs,
          isLink: false,
        }
      }
      if (isDirectory(path)) {
        return { kind: 'dir', size: 96, mtimeMs: FIRST_MTIME, isLink: false }
      }
      throw rejection('stat', path, 'ENOENT')
    },
  }
}

export interface FakeGit {
  run: RunProcess
  /** Every command run so far. */
  calls: { argv: readonly string[]; cwd: string | undefined }[]
}

const git = (answer: () => ReturnType<RunProcess>): FakeGit => {
  const calls: FakeGit['calls'] = []

  return {
    calls,
    run: (argv, init) => {
      calls.push({ argv, cwd: init?.cwd })

      return answer()
    },
  }
}

const exited = (exitCode: number, stdout: string, stderr: string) => async () => ({
  exitCode,
  stdout,
  stderr,
})

/** `git ls-files -z` in a repository: the map files, tracked or not, ignored or not. */
export const gitListing = (...paths: string[]): FakeGit =>
  git(exited(0, paths.map(path => `${path}\0`).join(''), ''))

/** `git ls-files` outside a repository, as git 2 answers under `LC_ALL=C`. */
export const noGitRepository = (): FakeGit =>
  git(
    exited(
      128,
      '',
      'fatal: not a git repository (or any of the parent directories): .git\n',
    ),
  )

/** `$.process.run` when `git` is not on the `PATH`, as recorded in the app. */
export const gitMissing = (): FakeGit =>
  git(async () => {
    const error = new Error(
      `${PLUGIN}: $.process.run(git) failed to start: ENOENT: Executable not found in $PATH: "git"`,
    )
    error.name = 'HooksError'
    throw error
  })

export const gitFailing = (exitCode: number, stderr: string): FakeGit =>
  git(exited(exitCode, '', stderr))
