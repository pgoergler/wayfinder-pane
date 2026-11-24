import type { TrackerFailure } from '../domain/model'
import type { RunProcess } from '../local-markdown/tracker'

/** What `gh api -i` prints: the status line, the headers, then the body. */
export interface GhResponse {
  status: number | null
  /** Header values by their lowercased name. */
  headers: Record<string, string>
  body: string
}

export type GhOutcome =
  | { kind: 'answered'; response: GhResponse }
  /** `304 Not Modified`: what `If-None-Match` named is still current. */
  | { kind: 'not-modified' }
  | { kind: 'failed'; failure: TrackerFailure }

/** How long to wait when a rate limit names no time to come back. */
export const RATE_LIMIT_DEFAULT_WAIT_MS = 60_000

/** A rejection of `$.process` carries its code in its message only. */
export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

export const unreachable = (message: string): TrackerFailure => ({
  kind: 'unreachable',
  message,
})

export const parseResponse = (stdout: string): GhResponse => {
  const blank = /\r?\n\r?\n/.exec(stdout)
  const head = blank === null ? stdout : stdout.slice(0, blank.index)
  const body = blank === null ? '' : stdout.slice(blank.index + blank[0].length)
  const [statusLine = '', ...lines] = head.split(/\r?\n/)
  const [, status] = /^HTTP\/[\d.]+ (\d{3})\b/.exec(statusLine) ?? []

  const headers: Record<string, string> = {}
  for (const line of lines) {
    const colon = line.indexOf(':')
    if (colon > 0) headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim()
  }

  return { status: status === undefined ? null : Number(status), headers, body }
}

/**
 * When a rate limit lifts, in epoch milliseconds: `Retry-After` (seconds to
 * wait), else `X-RateLimit-Reset` (epoch seconds), else a default wait.
 */
const resetAtOf = (headers: Record<string, string>, now: number): number => {
  const retryAfter = Number(headers['retry-after'])
  if (Number.isFinite(retryAfter) && retryAfter > 0) return now + retryAfter * 1000

  const reset = Number(headers['x-ratelimit-reset'])
  if (Number.isFinite(reset) && reset * 1000 > now) return reset * 1000

  return now + RATE_LIMIT_DEFAULT_WAIT_MS
}

/**
 * The failure of a `gh` that started and exited with an error.
 *
 * Observed forms: exit code 4 without authentication, `Bad credentials (HTTP
 * 401)` with a rejected token. The rate limit was never observed: its form is
 * ASSUMED from GitHub's documentation (a message that names a "rate limit",
 * `Retry-After` or `X-RateLimit-Reset` headers). A real form that differs
 * falls to `unreachable`, with its exact message.
 */
export const failureOf = (
  result: { exitCode: number; stderr: string },
  response: GhResponse,
  now: number,
): TrackerFailure => {
  const message = result.stderr.trim() || `gh exited with code ${result.exitCode}`

  if (result.exitCode === 4 || response.status === 401 || /\(HTTP 401\)/.test(result.stderr)) {
    return { kind: 'not-authenticated', message }
  }
  if (/rate limit/i.test(result.stderr)) {
    return { kind: 'rate-limited', message, resetAt: resetAtOf(response.headers, now) }
  }

  return unreachable(message)
}

/**
 * Runs `gh api -i` in `root`, so `gh` resolves `{owner}` and `{repo}` from the
 * repository of the session folder.
 */
export const callGh = async (
  run: RunProcess,
  root: string,
  now: () => number,
  args: readonly string[],
): Promise<GhOutcome> => {
  let result: Awaited<ReturnType<RunProcess>>
  try {
    result = await run(['gh', 'api', '-i', ...args], root === '' ? undefined : { cwd: root })
  } catch (error) {
    const message = messageOf(error)

    return {
      kind: 'failed',
      failure: message.includes('failed to start: ENOENT')
        ? { kind: 'tool-missing', message }
        : unreachable(message),
    }
  }

  const response = parseResponse(result.stdout)
  if (result.exitCode === 0) return { kind: 'answered', response }
  // `gh` renders a `304` as a failure: exit code 1, `gh: HTTP 304`, no body.
  if (response.status === 304 || /^gh: HTTP 304\s*$/.test(result.stderr)) {
    return { kind: 'not-modified' }
  }

  return { kind: 'failed', failure: failureOf(result, response, now()) }
}
