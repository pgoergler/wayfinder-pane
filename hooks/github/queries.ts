import { MAP_LABEL } from '../local-markdown/rules'
import { PAGE } from './rules'

export type IssueState = 'OPEN' | 'CLOSED'

export interface Connection<Node> {
  totalCount: number
  nodes: Node[]
}

export interface PageInfo {
  hasNextPage: boolean
  endCursor: string | null
}

export interface BlockerNode {
  number: number
  title: string
  url: string
  state: IssueState
}

export interface TicketNode {
  number: number
  title: string
  url: string
  state: IssueState
  labels: Connection<{ name: string }>
  assignees: Connection<{ login: string }>
  blockedBy: Connection<BlockerNode>
}

export interface MapIssue {
  number: number
  title: string
  url: string
  body: string
  labels: Connection<{ name: string }>
  subIssues: Connection<TicketNode> & { pageInfo: PageInfo }
}

export interface MapData {
  repository: { issue: MapIssue | null }
}

/**
 * One map in full: 3 points of the GraphQL rate limit per page of sub-issues
 * (measured: the cost follows the `first:` asked, not the nodes returned). It
 * is the query of the GitHub probe without the last comment of each ticket,
 * which the pane does not show, and which cost a fourth point.
 */
export const MAP_QUERY = `query($owner: String!, $repo: String!, $map: Int!, $after: String) {
  repository(owner: $owner, name: $repo) {
    issue(number: $map) {
      number title url body
      labels(first: ${PAGE}) { totalCount nodes { name } }
      subIssues(first: ${PAGE}, after: $after) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes {
          number title url state
          labels(first: ${PAGE}) { totalCount nodes { name } }
          assignees(first: ${PAGE}) { totalCount nodes { login } }
          blockedBy(first: ${PAGE}) { totalCount nodes { number title url state } }
        }
      }
    }
  }
}`

/** What the light query knows of a ticket: enough to count it, not to show it. */
export interface TicketOutline {
  number: number
  url: string
  state: IssueState
  /** A count asked without `first:` costs nothing. */
  assignees: { totalCount: number }
  /** `blockedBy` counts the open blockers only, in the map or out of it. */
  issueDependenciesSummary: { blockedBy: number }
}

export interface MapOutline {
  number: number
  title: string
  url: string
  body: string
  subIssues: Connection<TicketOutline>
}

export interface MapsData {
  repository: { issues: { pageInfo: PageInfo; nodes: MapOutline[] } }
}

/** How many maps the light query asks in one page. */
export const MAPS_PAGE = 20

/**
 * Every map with what its summary needs: 1 point per page of 20 maps
 * (measured). It carries the body of the map, and for each ticket its state,
 * whether it is assigned and how many open blockers it has. It does NOT carry
 * the labels: naming them costs 20 points more, so a ticket whose labels break
 * the convention is counted here as if they did not.
 */
export const MAPS_QUERY = `query($owner: String!, $repo: String!, $after: String) {
  repository(owner: $owner, name: $repo) {
    issues(labels: ["${MAP_LABEL}"], first: ${MAPS_PAGE}, after: $after, states: [OPEN, CLOSED], orderBy: { field: CREATED_AT, direction: ASC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number title url body
        subIssues(first: ${PAGE}) {
          totalCount
          nodes {
            number url state
            assignees { totalCount }
            issueDependenciesSummary { blockedBy }
          }
        }
      }
    }
  }
}`

/** The REST listing whose `ETag` tells whether the tickets of a map changed. */
export const subIssuesEndpoint = (map: number): string =>
  `repos/{owner}/{repo}/issues/${map}/sub_issues?per_page=${PAGE}`
