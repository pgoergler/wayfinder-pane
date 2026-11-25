import type { Ticket, WayfinderMap } from '../domain/model'
import type { RunProcess } from '../local-markdown/tracker'
import { copyCommand, type CopyIo } from './copying'
import type { Launch, Launches, TrackerKind } from './view'

/** How long a launch may go unclaimed before the pane calls it failed. */
export const LAUNCH_DELAY_MS = 5 * 60_000

/** What "Next" and "Start" ask of the engine. */
export interface LaunchIo {
  /** The folder of the session, absolute. */
  root(): Promise<string>
  run: RunProcess
  now(): Promise<number>
  /** Rewrites the launches the pane waits on. */
  keep(change: (launches: Launches) => Launches): Promise<unknown>
  /** Says a launch did not even leave: nothing in the pane can. */
  warn(message: string): unknown
  /** Where the command of a launch is copied, for the person to paste. */
  clipboard: CopyIo
}

/** What a launch is filed under: one per ticket, and one "Next" per map. */
export const launchKey = (map: WayfinderMap, ticket?: Ticket): string =>
  ticket === undefined ? `next:${map.ref.id}` : `start:${map.ref.id}:${ticket.id}`

/**
 * The command the new session runs, once pasted there. A local map and its
 * ticket are named by their paths from the folder of the session, GitHub ones
 * by their URLs.
 */
export const launchCommand = (tracker: TrackerKind, map: WayfinderMap, ticket?: Ticket): string =>
  ['/wayfinder', tracker === 'github' ? map.ref.location : map.ref.id, ...(ticket ? [ticket.id] : [])].join(' ')

/**
 * The link that opens a session of the app in `root`, its prompt filled in
 * with `prompt` or left empty. The app takes a prompt as plain text: a slash
 * command in it is not run as one, so a command is never sent this way.
 */
export const launchLink = (root: string, prompt?: string): string =>
  `claude://code/new?${prompt === undefined ? '' : `q=${encodeURIComponent(prompt)}&`}folder=${encodeURIComponent(root)}`

/** What the person is told once the command of a launch is on the clipboard. */
export const PASTE_HINT = 'Command copied: paste it in the new session, then press Enter'

const isUnclaimed = (ticket: Ticket): boolean =>
  ticket.errors.length === 0 && ticket.open && ticket.claimant === null

/**
 * Where a launch stands on the map as last read: `null` once a ticket it
 * waited on was claimed (or closed, or is gone), which is all the pane ever
 * sees of the session; else `starting`, then `failed` past the delay.
 */
export const launchStatus = (
  launch: Launch | undefined,
  map: WayfinderMap,
  now: number,
): 'starting' | 'failed' | null => {
  if (launch === undefined) return null

  const unclaimed = new Set(map.tickets.filter(isUnclaimed).map(ticket => ticket.id))
  if (launch.waiting.some(id => !unclaimed.has(id))) return null

  return now - launch.at < LAUNCH_DELAY_MS ? 'starting' : 'failed'
}

/** The launches without those that failed: "Refresh" clears their message. */
export const withoutFailed = (launches: Launches, now: number): Launches =>
  Object.fromEntries(
    Object.entries(launches).filter(([, launch]) => now - launch.at < LAUNCH_DELAY_MS),
  )

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/** Opens a session link; says why when it did not open. Whether it did. */
export const openLink = async (io: LaunchIo, link: string): Promise<boolean> => {
  try {
    const { exitCode, stderr } = await io.run(['open', link])
    if (exitCode === 0) return true

    io.warn(`Wayfinder: the session link did not open (open exited ${exitCode}): ${stderr.trim()}`)
  } catch (error) {
    io.warn(`Wayfinder: the session link did not open: ${messageOf(error)}`)
  }

  return false
}

/**
 * Copies the command of the map ("Next") or of one of its tickets ("Start"),
 * opens a new session with an empty prompt for the person to paste it in, and
 * starts waiting for the claim. A command that was not copied opens nothing.
 * Pressed again while waiting, it copies and opens again and the delay starts
 * over: there is no cancelling.
 */
export const launch = async (
  io: LaunchIo,
  tracker: TrackerKind,
  map: WayfinderMap,
  ticket?: Ticket,
): Promise<void> => {
  if (!(await copyCommand(io.clipboard, launchCommand(tracker, map, ticket), PASTE_HINT))) return
  if (!(await openLink(io, launchLink(await io.root())))) return

  const at = await io.now()
  const waiting = ticket === undefined ? map.tickets.filter(isUnclaimed).map(other => other.id) : [ticket.id]
  await io.keep(launches => ({ ...launches, [launchKey(map, ticket)]: { at, waiting } }))
}
