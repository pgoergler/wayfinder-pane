import type { ConventionError, WayfinderMap } from '../domain/model'
import { WAYFINDING_OPERATIONS } from '../local-markdown/convention'
import { LAUNCH_DELAY_MS, launchLink, openLink, type LaunchIo } from './launching'
import { TRACKER_DOCUMENT, type Launch, type Launches, type TrackerKind } from './view'

/** Every breach of the convention on a map: its own, then its tickets' by number. */
export const conventionErrors = (map: WayfinderMap): ConventionError[] => [
  ...map.errors,
  ...[...map.tickets].sort((a, b) => a.number - b.number).flatMap(ticket => ticket.errors),
]

/**
 * Whether "Fix" can mend a map: the session it opens is handed the local
 * markdown convention, which says nothing of a GitHub map.
 */
export const isFixable = (tracker: TrackerKind, map: WayfinderMap): boolean =>
  tracker === 'local-markdown' && conventionErrors(map).length > 0

/** What a session opened by "Fix" is filed under: one per map. */
export const fixKey = (map: WayfinderMap): string => `fix:${map.ref.id}`

/**
 * What the session opened by "Fix" is asked: the map, each breach (file,
 * rule), what to mend alone, then the one copy of the convention to write in
 * the tracker document of the repository.
 */
export const fixPrompt = (map: WayfinderMap): string => {
  const errors = conventionErrors(map)

  return [
    `Fix the wayfinder map « ${map.ref.title} » (${map.ref.id}): it breaks the local markdown convention in ${errors.length} ${errors.length === 1 ? 'place' : 'places'}.`,
    '',
    ...errors.map((error, index) => `${index + 1}. ${error.file} — ${error.rule}`),
    '',
    'Fix alone what is mechanical. Ask me whenever a fix needs judgement (a missing blocker, a suffix that contradicts the type). Do not resolve any ticket.',
    '',
    `Then check ${TRACKER_DOCUMENT}: if it has no « Wayfinding operations » section, write the one below; if it has a different one, show me the difference and ask before replacing it; if the document is missing, tell me and ask where to write it.`,
    '',
    WAYFINDING_OPERATIONS,
  ].join('\n')
}

/**
 * Whether the pane still waits on a session "Fix" opened: for the delay of a
 * launch. A fixing session claims nothing; a read that finds no error left
 * ends the wait (`withoutFix`).
 */
export const isFixing = (launch: Launch | undefined, now: number): boolean =>
  launch !== undefined && now - launch.at < LAUNCH_DELAY_MS

/** The launches without the fix of `map`; the same object when it holds none. */
export const withoutFix = (launches: Launches, map: WayfinderMap): Launches => {
  const key = fixKey(map)
  if (!(key in launches)) return launches

  return Object.fromEntries(Object.entries(launches).filter(([other]) => other !== key))
}

/** Opens a new session asked to mend `map`, and starts waiting for a clean read. */
export const fix = async (io: LaunchIo, map: WayfinderMap): Promise<void> => {
  if (!(await openLink(io, launchLink(await io.root(), fixPrompt(map))))) return

  const at = await io.now()
  await io.keep(launches => ({ ...launches, [fixKey(map)]: { at, waiting: [] } }))
}
