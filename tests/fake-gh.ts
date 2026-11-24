import type { MapIssue, MapOutline } from '../hooks/github/queries'
import type { RunProcess } from '../hooks/local-markdown/tracker'
import { ROOT } from './fake-fs'
import { PROBE_ETAG, PROBE_MAP, PROBE_OUTLINE } from './fixtures/github-probe'

const PLUGIN = 'wayfinder-pane'

export interface GhAnswer {
  exitCode: number
  stdout: string
  stderr: string
}

export interface GhCall {
  argv: readonly string[]
  cwd: string | undefined
}

export interface FakeGh {
  run: RunProcess
  /** Every command run so far. */
  calls: GhCall[]
}

/** A fake `$.process.run` that answers each `gh` call by `answer`. */
export const fakeGh = (answer: (call: GhCall) => GhAnswer): FakeGh => {
  const calls: GhCall[] = []

  return {
    calls,
    run: async (argv, init) => {
      const call = { argv, cwd: init?.cwd }
      calls.push(call)

      return answer(call)
    },
  }
}

/** The value of `--flag name=value` in a call (`-F map=1`, `-f query=…`). */
export const fieldOf = (call: GhCall, name: string): string | undefined => {
  for (const [index, argument] of call.argv.entries()) {
    const value = call.argv[index + 1]
    if ((argument === '-F' || argument === '-f') && value?.startsWith(`${name}=`)) {
      return value.slice(name.length + 1)
    }
  }

  return undefined
}

export const headerOf = (call: GhCall, name: string): string | undefined => {
  for (const [index, argument] of call.argv.entries()) {
    const value = call.argv[index + 1]
    if (argument === '-H' && value?.startsWith(`${name}: `)) return value.slice(name.length + 2)
  }

  return undefined
}

export const isGraphql = (call: GhCall): boolean => call.argv[3] === 'graphql'
export const isMapRead = (call: GhCall): boolean =>
  isGraphql(call) && fieldOf(call, 'map') !== undefined
export const isMapsList = (call: GhCall): boolean =>
  isGraphql(call) && fieldOf(call, 'map') === undefined
export const isPoll = (call: GhCall): boolean => !isGraphql(call)

/**
 * What `gh api -i` prints, as recorded against GitHub: a status line ended by
 * a line feed, headers ended by a carriage return and a line feed, an empty
 * line, the body.
 */
const printed = (status: string, headers: Record<string, string>, body: string): string =>
  `HTTP/2.0 ${status}\n${Object.entries(headers)
    .map(([name, value]) => `${name}: ${value}\r\n`)
    .join('')}\r\n${body}`

const JSON_HEADERS = { 'Content-Type': 'application/json; charset=utf-8' }

export const answered = (body: unknown, headers: Record<string, string> = {}): GhAnswer => ({
  exitCode: 0,
  stdout: printed('200 OK', { ...JSON_HEADERS, ...headers }, JSON.stringify(body)),
  stderr: '',
})

export const mapAnswer = (issue: MapIssue | null): GhAnswer =>
  answered({ data: { repository: { issue } } })

export const mapsAnswer = (
  nodes: MapOutline[],
  pageInfo = { hasNextPage: false, endCursor: null as string | null },
): GhAnswer => answered({ data: { repository: { issues: { pageInfo, nodes } } } })

/** The REST listing of the sub-issues: the adapter reads its `ETag` only. */
export const pollAnswer = (etag: string = PROBE_ETAG): GhAnswer =>
  answered([{ number: 2 }, { number: 3 }, { number: 4 }, { number: 5 }], { Etag: etag })

/** A `304`, as recorded: exit code 1, `gh: HTTP 304`, no body. */
export const notModified = (etag: string = PROBE_ETAG): GhAnswer => ({
  exitCode: 1,
  stdout: printed('304 Not Modified', { Etag: etag }, ''),
  stderr: 'gh: HTTP 304\n',
})

/** `gh` without authentication, as recorded by the probe. */
export const NOT_LOGGED_IN_MESSAGE =
  'To get started with GitHub CLI, please run:  gh auth login\nAlternatively, populate the GH_TOKEN environment variable with a GitHub API authentication token.'

export const notLoggedIn = (): GhAnswer => ({
  exitCode: 4,
  stdout: '',
  stderr: `${NOT_LOGGED_IN_MESSAGE}\n`,
})

/** `gh` with a token GitHub rejects, as recorded by the probe. */
export const badCredentials = (): GhAnswer => ({
  exitCode: 1,
  stdout: printed(
    '401 Unauthorized',
    JSON_HEADERS,
    '{"message":"Bad credentials","documentation_url":"https://docs.github.com/rest","status":"401"}',
  ),
  stderr: 'gh: Bad credentials (HTTP 401)\n',
})

/** A REST endpoint that names nothing, as recorded. */
export const notFound = (): GhAnswer => ({
  exitCode: 1,
  stdout: printed('404 Not Found', JSON_HEADERS, '{"message":"Not Found","status":"404"}'),
  stderr: 'gh: Not Found (HTTP 404)\n',
})

/**
 * A rate limit. ASSUMED FORM, never observed: the message and the headers
 * are the ones GitHub's documentation gives.
 */
export const rateLimited = (headers: Record<string, string> = {}): GhAnswer => ({
  exitCode: 1,
  stdout: printed(
    '403 Forbidden',
    { ...JSON_HEADERS, ...headers },
    '{"message":"API rate limit exceeded for user ID 1458015."}',
  ),
  stderr: 'gh: API rate limit exceeded for user ID 1458015. (HTTP 403)\n',
})

export const exited = (exitCode: number, stderr: string): GhAnswer => ({
  exitCode,
  stdout: '',
  stderr,
})

const rejecting = (message: string): FakeGh => {
  const calls: GhCall[] = []

  return {
    calls,
    run: async (argv, init) => {
      calls.push({ argv, cwd: init?.cwd })
      const error = new Error(message)
      error.name = 'HooksError'
      throw error
    },
  }
}

export const GH_MISSING_MESSAGE = `${PLUGIN}: $.process.run(gh) failed to start: ENOENT: Executable not found in $PATH: "gh"`

/** `$.process.run` when `gh` is not on the `PATH`, as recorded in the app. */
export const ghMissing = (): FakeGh => rejecting(GH_MISSING_MESSAGE)

/** `$.process.run` rejecting for another reason than a missing executable. */
export const ghRejecting = (message: string): FakeGh => rejecting(message)

export interface ProbeAnswers {
  map?: (call: GhCall) => GhAnswer
  maps?: (call: GhCall) => GhAnswer
  poll?: (call: GhCall) => GhAnswer
}

/** A `gh` that answers as the probe repository did, one kind of call rewritten. */
export const probeGh = (answers: ProbeAnswers = {}): FakeGh =>
  fakeGh(call => {
    if (isMapRead(call)) return (answers.map ?? (() => mapAnswer(PROBE_MAP)))(call)
    if (isMapsList(call)) return (answers.maps ?? (() => mapsAnswer([PROBE_OUTLINE])))(call)

    return (answers.poll ?? (() => pollAnswer()))(call)
  })

/** A clock a test moves by hand. */
export const clock = (start = 1_795_600_000_000) => {
  let time = start

  return {
    now: () => time,
    advance: (milliseconds: number) => {
      time += milliseconds
    },
  }
}

export { ROOT }
