import { summarizeMap } from '../domain/map-status'
import type {
  MapSummary,
  Tracker,
  TrackerFailure,
  WayfinderMap,
} from '../domain/model'
import { MAP_LABEL } from '../local-markdown/rules'
import type { RunProcess } from '../local-markdown/tracker'
import { callGh, messageOf, unreachable, type GhResponse } from './gh'
import {
  MAP_QUERY,
  MAPS_QUERY,
  subIssuesEndpoint,
  type MapData,
  type MapIssue,
  type MapOutline,
  type MapsData,
} from './queries'
import { PAGE } from './rules'
import { isMap, outlineMap, translateMap } from './translate'

export interface GitHubDependencies {
  /** `$.process.run`: runs `gh`. */
  run: RunProcess
  /**
   * The folder of the session, absolute: `gh` reads there which repository
   * it is asked about. Empty: the working directory.
   */
  root: string
  /** The time, in epoch milliseconds. */
  now: () => number
}

export interface GitHubTracker extends Tracker {
  /**
   * Drops what is kept of the maps already read: the next `readMap` asks
   * GitHub for the whole map, whatever the `ETag` says.
   */
  forget(): void
}

/**
 * How long a map already read is trusted on its `ETag` alone. The `ETag` is
 * the one of the tickets of the map: it does not see the body of the map.
 */
export const FULL_READ_EVERY_MS = 5 * 60 * 1000

/** A failure of access, carried up to the method of the port that returns it. */
class AccessFailure extends Error {
  readonly failure: TrackerFailure

  constructor(failure: TrackerFailure) {
    super(failure.message)
    this.failure = failure
  }
}

const failed = (error: unknown): TrackerFailure =>
  error instanceof AccessFailure ? error.failure : unreachable(messageOf(error))

interface KeptMap {
  map: WayfinderMap
  etag: string | null
  readAt: number
}

/**
 * The GitHub adapter of the `Tracker` port: a map is an issue labelled
 * `wayfinder:map`, its tickets are its sub-issues. It reads through `gh api`,
 * and never writes.
 *
 * `readMap` keeps each map with the `ETag` of its tickets: for five minutes a
 * re-read is one conditional REST request, free when GitHub answers `304`,
 * and the map is asked again in full only when the `ETag` moved.
 */
export const createGitHubTracker = ({ run, root, now }: GitHubDependencies): GitHubTracker => {
  const kept = new Map<string, KeptMap>()

  const gh = (args: readonly string[]) => callGh(run, root, now, args)

  const graphql = async <Data>(query: string, fields: readonly string[]): Promise<Data> => {
    const outcome = await gh([
      'graphql',
      '-F',
      'owner={owner}',
      '-F',
      'repo={repo}',
      ...fields,
      '-f',
      `query=${query}`,
    ])
    if (outcome.kind === 'failed') throw new AccessFailure(outcome.failure)
    if (outcome.kind === 'not-modified') throw new AccessFailure(unreachable('gh: HTTP 304'))

    return dataOf<Data>(outcome.response)
  }

  const after = (cursor: string | null): string[] =>
    cursor === null ? [] : ['-f', `after=${cursor}`]

  /** The issue of a map with all its sub-issues, page after page. */
  const fetchMap = async (number: number): Promise<MapIssue> => {
    let issue: MapIssue | null = null
    let cursor: string | null = null

    do {
      const data: MapData = await graphql<MapData>(MAP_QUERY, [
        '-F',
        `map=${number}`,
        ...after(cursor),
      ])
      const page = data.repository.issue
      if (page === null) {
        throw new AccessFailure(unreachable(`GitHub has no issue #${number} in this repository.`))
      }

      if (issue !== null) page.subIssues.nodes.unshift(...issue.subIssues.nodes)
      issue = page
      cursor = page.subIssues.pageInfo.hasNextPage ? page.subIssues.pageInfo.endCursor : null
    } while (cursor !== null)

    return issue
  }

  const fetchOutlines = async (): Promise<MapOutline[]> => {
    const outlines: MapOutline[] = []
    let cursor: string | null = null

    do {
      const data: MapsData = await graphql<MapsData>(MAPS_QUERY, after(cursor))
      const { nodes, pageInfo } = data.repository.issues
      outlines.push(...nodes)
      cursor = pageInfo.hasNextPage ? pageInfo.endCursor : null
    } while (cursor !== null)

    return outlines
  }

  /**
   * The `ETag` of the tickets of a map, or `'unchanged'` when it still is
   * `known`. Asked before the map itself: a change that lands between the two
   * requests is read at once, and at worst read again.
   */
  const pollTickets = async (
    number: number,
    known: string | null,
  ): Promise<string | null | 'unchanged'> => {
    const outcome = await gh([
      subIssuesEndpoint(number),
      ...(known === null ? [] : ['-H', `If-None-Match: ${known}`]),
    ])
    if (outcome.kind === 'failed') throw new AccessFailure(outcome.failure)
    if (outcome.kind === 'answered') return outcome.response.headers['etag'] ?? null
    if (known === null) throw new AccessFailure(unreachable('gh: HTTP 304'))

    return 'unchanged'
  }

  return {
    listMaps: async () => {
      try {
        const summaries: MapSummary[] = []
        for (const outline of await fetchOutlines()) {
          // The light query holds one page of tickets: a longer map is read in full.
          const map =
            outline.subIssues.totalCount > outline.subIssues.nodes.length
              ? translateMap(await fetchMap(outline.number))
              : outlineMap(outline)
          summaries.push(summarizeMap(map))
        }

        return summaries
      } catch (error) {
        return failed(error)
      }
    },

    readMap: async ref => {
      try {
        const number = Number(ref.id)
        if (!Number.isInteger(number) || number <= 0) {
          return unreachable(`${ref.id} is not the number of a GitHub issue.`)
        }

        const known = kept.get(ref.id)
        const isTrusted = known !== undefined && now() - known.readAt < FULL_READ_EVERY_MS
        // The `ETag` is the one of the first page: it says nothing of a longer map.
        const isPolled = known === undefined || known.map.tickets.length <= PAGE

        const etag = isPolled
          ? await pollTickets(number, isTrusted ? known.etag : null)
          : null
        if (etag === 'unchanged' && known !== undefined) return known.map

        const issue = await fetchMap(number)
        if (!isMap(issue)) {
          kept.delete(ref.id)

          return unreachable(
            `${issue.url} is no longer a wayfinder map: it has no \`${MAP_LABEL}\` label.`,
          )
        }

        const map = translateMap(issue)
        kept.set(ref.id, { map, etag: etag === 'unchanged' ? null : etag, readAt: now() })

        return map
      } catch (error) {
        return failed(error)
      }
    },

    forget: () => {
      kept.clear()
    },
  }
}

const dataOf = <Data>(response: GhResponse): Data => {
  let answer: { data?: Data | null }
  try {
    answer = JSON.parse(response.body) as { data?: Data | null }
  } catch (error) {
    throw new AccessFailure(unreachable(`gh answered what is not JSON: ${messageOf(error)}`))
  }
  if (answer.data === undefined || answer.data === null) {
    throw new AccessFailure(unreachable('gh answered without `data`.'))
  }

  return answer.data
}
