// The contract of what the mod keeps in `$.state`. `claude plugin validate`
// wants it self-contained, so the view is spelled out here; `hooks/pane/view.ts`
// checks at compile time that it is the `PaneView` built from the domain model.

export type WayfinderPaneRef = { id: string; title: string; location: string }

export type WayfinderPaneConventionError = { file: string; rule: string }

export type WayfinderPaneBlocker =
  | { kind: 'ticket'; ticketId: string }
  | { kind: 'external'; label: string; url?: string; state: 'open' | 'closed' | 'unknown' }

export type WayfinderPaneTicket = {
  id: string
  number: number
  title: string
  type: 'research' | 'prototype' | 'grilling' | 'task' | 'decision'
  mode: 'HITL' | 'AFK' | 'unknown'
  open: boolean
  claimant: string | null
  blockers: WayfinderPaneBlocker[]
  errors: WayfinderPaneConventionError[]
}

export type WayfinderPaneMap = {
  ref: WayfinderPaneRef
  tickets: WayfinderPaneTicket[]
  notYetSpecified: string
  outOfScope: string
  errors: WayfinderPaneConventionError[]
}

export type WayfinderPaneSummary = {
  ref: WayfinderPaneRef
  open: number
  claimed: number
  ready: number
  hasFog: boolean
}

export type WayfinderPaneFailure =
  | { kind: 'tool-missing' | 'not-authenticated' | 'unreachable'; message: string }
  | { kind: 'rate-limited'; message: string; resetAt: number }

export type WayfinderPaneDocument =
  | { kind: 'file'; label: string; path: string }
  | { kind: 'folder'; label: string }
  | { kind: 'missing'; label: string }

export type WayfinderPaneView =
  | { kind: 'unread' }
  | { kind: 'no-map' }
  | { kind: 'failure'; failure: WayfinderPaneFailure }
  | { kind: 'unrecognized'; declared: string | null }
  | {
      kind: 'map'
      tracker: 'local-markdown' | 'github'
      summaries: WayfinderPaneSummary[]
      map: WayfinderPaneMap
      documents: WayfinderPaneDocument[]
      readAt: number
      stale: WayfinderPaneFailure | null
    }

export type WayfinderPanePulse = { at: number; periodMs: number | null }

export type WayfinderPaneLaunches = Record<string, { at: number; waiting: string[] }>

declare module 'claude-code' {
  interface PluginState {
    'wayfinder-pane': {
      /** The last answer of the tracker, as the pane draws it. */
      view: Shaped<WayfinderPaneView>
      /** The last read and the wait before the timer's next: the loader. */
      pulse: WayfinderPanePulse
      /** The sessions the pane opened and waits on, by launch key. */
      launches: WayfinderPaneLaunches
      /** The sections unfolded, by map and section. */
      unfolded: Record<string, boolean>
      /** Whether the person closed the pane in this session. */
      isClosed: boolean
    }
  }
}
