import type { Elements, RenderChildren } from 'claude-code'
import { mapStatus, summarizeMap } from '../domain/map-status'
import type { ConventionError, Ticket, TrackerFailure, WayfinderMap } from '../domain/model'
import { ticketState } from '../domain/ticket-state'
import {
  BADGE_HEIGHT,
  BAR_HEIGHT,
  BAR_WIDTH,
  DOT_SIZE,
  RING_SIZE,
  SECTION_COLORS,
  badge,
  badgeWidth,
  dot,
  ring,
  segmentBar,
  tint,
} from './graphics'
import { conventionErrors, fixKey, isFixable, isFixing } from './fixing'
import { launchKey, launchStatus } from './launching'
import { resumesAt } from './rhythm'
import { TRACKER_DOCUMENT, type Launches, type MapDocument, type PaneView, type Pulse, type TrackerKind } from './view'
import {
  FAILURE_ADVICE,
  FAILURE_TITLES,
  UNKNOWN_TRACKER_RETRY,
  UNKNOWN_TRACKER_WHY,
  clockTime,
  codeBlock,
  countsUnreadable,
  errorCount,
  fileName,
  fromRoot,
  itemCount,
  markdownLink,
  resumption,
  retryCadence,
  rowHint,
  shortened,
  ticketNumber,
} from './wording'

/** The gestures of the pane; the drawing decides none of them. */
export interface PaneActions {
  refresh(): unknown
  select(mapId: string): unknown
  /** Folds or unfolds a section, named by `sectionKey`. */
  toggle(section: string): unknown
  next(tracker: TrackerKind, map: WayfinderMap): unknown
  start(tracker: TrackerKind, map: WayfinderMap, ticket: Ticket): unknown
  /** Opens a session asked to mend the convention errors of `map`. */
  fix(map: WayfinderMap): unknown
  /** Copies a command the pane proposes. */
  copy(command: string): unknown
  /** Closes the pane: the cross of the desktop app's tab does not. */
  close(): unknown
}

export type Section = keyof typeof SECTION_COLORS

export const sectionKey = (map: WayfinderMap, section: Section): string =>
  `${map.ref.id}:${section}`

/** What the errors of a file unfold under: `file` is the map or one of its tickets. */
export const errorsKey = (file: string): string => `errors:${file}`

const ERROR_RED = '#d9534f'

const HOVER_GREY = 'rgba(128, 128, 128, 0.2)'
/** How much sooner than the title the hint of a row narrows, and to what width at least. */
const HINT_SHRINK = 100
const HINT_FLOOR = 8
const SECTION_TITLES: Record<Section, string> = {
  notYetSpecified: 'Not yet specified',
  outOfScope: 'Out of scope',
  documents: 'Documents',
}

type Desktop = Elements['desktop']
type MapView = Extract<PaneView, { kind: 'map' }>

/** What the drawing knows of the reads: the last one, and the time it is drawn at. */
export interface Reads {
  pulse: Pulse
  now: number
  /** The sessions the pane opened and waits on. */
  launches: Launches
}

const LAUNCH_WORDS = { starting: 'starting…', failed: 'not claimed after 5 min' } as const

/** Where a launch stands, said next to its gesture; nothing once it is claimed. */
const drawLaunch = ({ Text }: Desktop, status: 'starting' | 'failed' | null) =>
  status === null ? null : (
    <Text
      key={`launch-${status}`}
      size="caption"
      dimColor={status === 'starting'}
      color={status === 'failed' ? 'error' : undefined}
    >
      {LAUNCH_WORDS[status]}
    </Text>
  )

/** A gesture that is not offered now: a native `Button` cannot be disabled. */
const drawIdle = ({ Box, Text }: Desktop, label: string) => (
  <Box borderStyle="round" borderDimColor paddingX={1}>
    <Text dimColor>{label}</Text>
  </Box>
)

/**
 * "Refresh", and what the timer does: `rhythm` is the ring that fills until
 * its next read, or the time a rate limit lifts, during which "Refresh" is
 * idle. `mood` says the rhythm in words; a screen the timer has no period to
 * show for draws no ring.
 */
const refreshParts = (
  ui: Desktop,
  act: PaneActions,
  view: PaneView,
  { pulse, now }: Reads,
  mood: string,
  hasRing = true,
) => {
  const { Box, Text, Button, Svg } = ui
  const resetAt = resumesAt(view)

  if (resetAt !== null && now < resetAt) {
    return {
      button: drawIdle(ui, 'Refresh'),
      rhythm: (
        <Text dimColor size="caption">
          {resumption(resetAt, now)}
        </Text>
      ),
    }
  }

  return {
    button: (
      <Button key="refresh" onPress={() => act.refresh()}>
        Refresh
      </Button>
    ),
    rhythm: pulse.periodMs !== null && pulse.periodMs > 0 && (
      <Box flexDirection="row" alignItems="center" gap={1}>
        <Text dimColor size="caption">
          {mood}
        </Text>
        {hasRing && (
          <Svg
            source={ring(pulse.periodMs, pulse.at)}
            alt="time to the next read"
            width={RING_SIZE}
            height={RING_SIZE}
            isInteractive
          />
        )}
      </Box>
    ),
  }
}

/** "Close": the cross of the desktop app's tab closes no mod pane (app 6.28899.6). */
const drawClose = ({ Button }: Desktop, act: PaneActions) => (
  <Button key="close" role="dismiss" onPress={() => act.close()}>
    Close
  </Button>
)

const drawRefresh = (
  ui: Desktop,
  act: PaneActions,
  view: PaneView,
  reads: Reads,
  mood: string,
  hasRing = true,
) => {
  const { Box } = ui
  const { button, rhythm } = refreshParts(ui, act, view, reads, mood, hasRing)

  return (
    <Box flexDirection="row" alignItems="center" gap={1}>
      {button}
      {drawClose(ui, act)}
      {rhythm}
    </Box>
  )
}

/** A screen that holds no map: what happened, then the way out. */
const drawNotice = (
  ui: Desktop,
  act: PaneActions,
  view: PaneView,
  reads: Reads,
  notice: { title: string; lines: string[]; command?: string },
) => {
  const { Box, Text, Svg } = ui

  return (
  <Box flexDirection="column" alignItems="center" gap={1} paddingX={1} paddingY={2}>
    <Svg source={dot('ready', 28)} alt={notice.title} width={28} height={28} />
    <Text size="heading" weight="semibold">
      {notice.title}
    </Text>
    {notice.lines.map(line => (
      <Text dimColor>{line}</Text>
    ))}
    {notice.command !== undefined && (
      <Text dimColor size="caption">
        Chart one with <Text mono>{notice.command}</Text>
      </Text>
    )}
    {drawRefresh(ui, act, view, reads, 'watching')}
  </Box>
  )
}

/**
 * A screen that holds no map because the tracker could not be read: what
 * happened, what it means, the exact message, what to do, then when it is
 * tried again. Never a "Fix": no session mends an access.
 */
const drawFailure = (
  ui: Desktop,
  act: PaneActions,
  view: PaneView,
  reads: Reads,
  failure: {
    title: string
    why: string
    /** The exact message of the tracker. */
    message?: string
    /** A document of the repository that holds the cause. */
    document?: string
    act?: string
    command?: string
    retry: string
    hasRing: boolean
  },
) => {
  const { Box, Text, Button, Svg, Markdown } = ui
  const { command } = failure

  return (
    <Box flexDirection="column" alignItems="center" gap={1} paddingX={1} paddingY={2}>
      <Svg source={dot('error', 28)} alt={failure.title} width={28} height={28} />
      <Text size="heading" weight="semibold">
        {failure.title}
      </Text>
      <Text dimColor>{failure.why}</Text>
      {failure.message !== undefined && <Markdown text={codeBlock(failure.message)} />}
      {failure.document !== undefined && (
        <Markdown text={markdownLink(failure.document, failure.document)} />
      )}
      {failure.act !== undefined && <Text>{failure.act}</Text>}
      {command !== undefined && (
        <Box flexDirection="row" alignItems="center" gap={1}>
          <Text mono weight="semibold">
            {command}
          </Text>
          <Button key="copy" onPress={() => act.copy(command)}>
            Copy
          </Button>
        </Box>
      )}
      {drawRefresh(ui, act, view, reads, failure.retry, failure.hasRing)}
    </Box>
  )
}

const adviceOn = (failure: TrackerFailure, periodMs: number | null) => ({
  title: FAILURE_TITLES[failure.kind],
  ...FAILURE_ADVICE[failure.kind],
  message: failure.message,
  retry: retryCadence(failure.kind, periodMs),
  hasRing: true,
})

/** "Fix", or the wait for the session it opened: a native `Button` cannot be disabled. */
const drawFix = (ui: Desktop, act: PaneActions, view: MapView, reads: Reads) => {
  const { Button } = ui
  const { map } = view

  if (view.stale !== null || !isFixable(view.tracker, map)) return null
  if (isFixing(reads.launches[fixKey(map)], reads.now)) return drawIdle(ui, 'fixing…')

  return (
    <Button key="fix" onPress={() => act.fix(map)}>
      Fix
    </Button>
  )
}

const drawHeader = (ui: Desktop, act: PaneActions, view: MapView, reads: Reads) => {
  const { Box, Text, Button, Select, Svg } = ui
  const { map, summaries, stale } = view
  const summary = summarizeMap(map)
  const status = mapStatus(summary)
  const done = map.tickets.length - summary.open
  const errors = conventionErrors(map).length
  const errorsLabel = errorCount(errors)
  const refresh = refreshParts(ui, act, view, reads, stale === null ? 'live' : 'retrying')

  return (
    <Box flexDirection="column" gap={1} paddingX={1}>
      <Box flexDirection="row" alignItems="center" justifyContent="space-between" gap={1}>
        <Box flexGrow={1} flexShrink={1} minWidth={0}>
          <Select
            key="map"
            value={map.ref.id}
            options={summaries.map(other => ({
              value: other.ref.id,
              label: `${other.ref.title} — ${mapStatus(other)}`,
            }))}
            onSelect={value => void act.select(value)}
          />
        </Box>
        <Box flexShrink={0} flexDirection="row" alignItems="center" gap={1}>
          {errors > 0 && (
            <Svg
              source={badge(errorsLabel, ERROR_RED)}
              alt={`${errors} convention ${errors === 1 ? 'error' : 'errors'}`}
              width={badgeWidth(errorsLabel)}
              height={BADGE_HEIGHT}
            />
          )}
          <Svg
            source={badge(status)}
            alt={`map state: ${status}`}
            width={badgeWidth(status)}
            height={BADGE_HEIGHT}
          />
        </Box>
      </Box>
      <Box flexDirection="row" alignItems="center" gap={1}>
        <Svg
          source={segmentBar(map.tickets.length, done, summary.claimed)}
          alt={`${done} of ${map.tickets.length} tickets done, ${summary.claimed} in progress`}
          width={BAR_WIDTH}
          height={BAR_HEIGHT}
          isInteractive
        />
        <Text size="caption" weight="semibold" tabular>
          {String(done)}
          <Text dimColor> / {String(map.tickets.length)}</Text>
        </Text>
      </Box>
      <Box flexDirection="row" alignItems="center" gap={1}>
        {stale === null ? (
          <Box flexDirection="row" alignItems="center" gap={1}>
            <Button key="next" onPress={() => act.next(view.tracker, map)}>
              Next
            </Button>
            {drawLaunch(ui, launchStatus(reads.launches[launchKey(map)], map, reads.now))}
          </Box>
        ) : (
          // A stale map launches nothing: what it calls ready may not be.
          drawIdle(ui, 'Next')
        )}
        {refresh.button}
        {drawFix(ui, act, view, reads)}
        {drawClose(ui, act)}
        {refresh.rhythm}
      </Box>
      {stale !== null && (
        <Box key="stale" flexDirection="column" borderStyle="round" borderColor="error" paddingX={1}>
          <Text color="error" weight="semibold">
            {FAILURE_TITLES[stale.kind]}
          </Text>
          <Text size="caption">{stale.message}</Text>
          <Text size="caption" dimColor>
            Showing the last successful read, {clockTime(view.readAt)}.
          </Text>
        </Box>
      )}
    </Box>
  )
}

/** What a row in error says at its right: its count, and the chevron that unfolds its rules. */
const drawErrorCount = (
  { Box, Text, Button }: Desktop,
  act: PaneActions,
  file: string,
  errors: readonly ConventionError[],
  isUnfolded: boolean,
) => (
  <Box flexShrink={0} flexDirection="row" alignItems="center" gap={1}>
    <Text color="error" size="caption">
      {errorCount(errors.length)}
    </Text>
    <Button key={`errors-${file}`} plain onPress={() => act.toggle(errorsKey(file))}>
      <Text color="error">{isUnfolded ? '▾' : '▸'}</Text>
    </Button>
  </Box>
)

/** The rules a file breaks, under its row: the file is the link of the row. */
const drawRules = ({ Box, Markdown }: Desktop, errors: readonly ConventionError[]) => (
  <Box flexDirection="column" paddingLeft={6} paddingRight={1}>
    {errors.map(error => (
      <Markdown text={error.rule} dimColor />
    ))}
  </Box>
)

/** The errors the map itself carries: a row at the head of its tickets. */
const drawMapRow = (
  ui: Desktop,
  act: PaneActions,
  view: MapView,
  unfolded: Readonly<Record<string, boolean>>,
) => {
  const { Box, Text, Svg, Markdown } = ui
  const { map } = view
  const isLocal = view.tracker === 'local-markdown'
  const isUnfolded = unfolded[errorsKey(map.ref.id)] === true

  return (
    <Box flexDirection="column">
      <Box
        key="row-map"
        flexDirection="row"
        alignItems="center"
        gap={1}
        paddingX={1}
        hover={{ backgroundColor: HOVER_GREY }}
      >
        <Box flexShrink={0}>
          <Svg source={dot('error')} alt="error" width={DOT_SIZE} height={DOT_SIZE} />
        </Box>
        <Box flexShrink={0}>
          <Text dimColor mono size="footnote">
            ··
          </Text>
        </Box>
        <Box flexGrow={1} flexShrink={1} minWidth={0}>
          <Markdown
            text={
              isLocal
                ? markdownLink(fileName(map.ref.id), map.ref.id)
                : markdownLink(map.ref.title, map.ref.location)
            }
          />
        </Box>
        {drawErrorCount(ui, act, map.ref.id, map.errors, isUnfolded)}
      </Box>
      {isUnfolded && drawRules(ui, map.errors)}
    </Box>
  )
}

const drawTickets = (
  ui: Desktop,
  act: PaneActions,
  view: MapView,
  reads: Reads,
  unfolded: Readonly<Record<string, boolean>>,
) => {
  const { Box, Text, Button, Svg, Markdown } = ui
  const { map } = view
  const byNumber = [...map.tickets].sort((a, b) => a.number - b.number)

  return (
    <Box flexDirection="column">
      <Box paddingX={1}>
        <Text size="caption" weight="semibold" dimColor>
          TICKETS
        </Text>
      </Box>
      {map.errors.length > 0 && drawMapRow(ui, act, view, unfolded)}
      {byNumber.map(ticket => {
        const state = ticketState(ticket, map)
        const pastille = state?.kind ?? 'error'
        const written = rowHint(ticket, state)
        const explained = countsUnreadable(state) ? written : shortened(written)
        const isUnfolded = state === null && unfolded[errorsKey(ticket.id)] === true
        const launched =
          state?.kind === 'ready' && view.stale === null
            ? launchStatus(reads.launches[launchKey(map, ticket)], map, reads.now)
            : null
        const hint = drawLaunch(ui, launched) ?? (
          <Text dimColor size="caption" wrap="truncate-end">
            {explained}
          </Text>
        )

        const row = (
          <Box
            key={`row-${ticket.id}`}
            flexDirection="row"
            alignItems="center"
            gap={1}
            paddingX={1}
            hover={{ backgroundColor: HOVER_GREY }}
          >
            <Box flexShrink={0}>
              <Svg source={dot(pastille)} alt={pastille} width={DOT_SIZE} height={DOT_SIZE} />
            </Box>
            <Box flexShrink={0}>
              <Text dimColor mono size="footnote">
                {ticketNumber(ticket.number)}
              </Text>
            </Box>
            <Box flexGrow={1} flexShrink={1} minWidth={0}>
              <Markdown text={markdownLink(ticket.title, ticket.id)} dimColor={state?.kind === 'done'} />
            </Box>
            {state === null ? (
              drawErrorCount(ui, act, ticket.id, ticket.errors, isUnfolded)
            ) : state.kind === 'ready' && view.stale === null ? (
              // A hover can only reveal: the place of "Start" is kept, and it
              // lands there in absolute, so nothing around it moves. The kept place
              // stretches to the height of the hint and centres "Start" on it: a box
              // without a height hung the button from the middle of the row.
              <Box flexShrink={0} flexDirection="row" gap={1}>
                {hint}
                <Box width={7} position="relative">
                  <Box
                    position="absolute"
                    right={0}
                    top={0}
                    bottom={0}
                    alignItems="center"
                    display="none"
                    hover={{ display: 'flex' }}
                  >
                    <Button key={`start-${ticket.id}`} onPress={() => act.start(view.tracker, map, ticket)}>
                      Start
                    </Button>
                  </Box>
                </Box>
              </Box>
            ) : (
              // A long hint (a claimant's name, many blockers) gives way to the
              // title: it is cut before the title wraps, down to a floor.
              <Box
                flexShrink={HINT_SHRINK}
                minWidth={explained === '' ? 0 : HINT_FLOOR}
                flexDirection="row"
                justifyContent="flex-end"
              >
                {hint}
              </Box>
            )}
          </Box>
        )

        return state === null ? (
          <Box flexDirection="column">
            {row}
            {isUnfolded && drawRules(ui, ticket.errors)}
          </Box>
        ) : (
          row
        )
      })}
    </Box>
  )
}

const drawDocument = ({ Text, Markdown }: Desktop, document: MapDocument) =>
  document.kind === 'file' ? (
    <Markdown text={markdownLink(document.label, document.path)} />
  ) : (
    <Text size="footnote" dimColor>
      {document.label}
      {document.kind === 'missing' ? ' · not created yet' : ''}
    </Text>
  )

const drawSections = (
  ui: Desktop,
  act: PaneActions,
  view: MapView,
  unfolded: Readonly<Record<string, boolean>>,
) => {
  const { Box, Text, Button, Svg, Markdown } = ui
  const { map, documents } = view
  const written = (markdown: string) =>
    view.tracker === 'local-markdown' ? fromRoot(markdown, map.ref.id) : markdown
  const prose = (markdown: string) =>
    itemCount(markdown) === 0 ? <Text dimColor>Nothing here.</Text> : <Markdown text={written(markdown)} />

  const sections: { id: Section; count: number; body: () => RenderChildren }[] = [
    {
      id: 'notYetSpecified',
      count: itemCount(map.notYetSpecified),
      body: () => prose(map.notYetSpecified),
    },
    { id: 'outOfScope', count: itemCount(map.outOfScope), body: () => prose(map.outOfScope) },
    {
      id: 'documents',
      count: documents.filter(document => document.kind !== 'missing').length,
      body: () => documents.map(document => drawDocument(ui, document)),
    },
  ]

  return (
    <Box flexDirection="column" gap={1}>
      {sections.map(section => {
        const key = sectionKey(map, section.id)
        const color = SECTION_COLORS[section.id]
        const count = String(section.count)

        return (
          <Box
            flexDirection="column"
            borderStyle="round"
            borderColor={color}
            backgroundColor={tint(color, 0.1)}
            paddingX={1}
          >
            <Box flexDirection="row" alignItems="center" justifyContent="space-between">
              <Box flexDirection="row" alignItems="center" gap={1}>
                <Button key={`toggle-${key}`} plain onPress={() => act.toggle(key)}>
                  <Text color={color}>{unfolded[key] ? '▾' : '▸'}</Text>
                </Button>
                <Text color={color} weight="bold">
                  {SECTION_TITLES[section.id]}
                </Text>
              </Box>
              <Svg
                source={badge(count, color)}
                alt={`${count} items`}
                width={badgeWidth(count)}
                height={BADGE_HEIGHT}
              />
            </Box>
            {unfolded[key] && (
              <Box flexDirection="column" paddingLeft={2} paddingBottom={1}>
                {section.body()}
              </Box>
            )}
          </Box>
        )
      })}
    </Box>
  )
}

/** The pane, drawn from the last answer of the tracker. */
export const drawPane = (
  ui: Desktop,
  act: PaneActions,
  view: PaneView,
  unfolded: Readonly<Record<string, boolean>>,
  reads: Reads,
) => {
  const { Box } = ui

  switch (view.kind) {
    case 'unread':
      return drawNotice(ui, act, view, reads, {
        title: 'Maps not read yet',
        lines: ['The tracker of this repository was not read in this session.'],
      })
    case 'no-map':
      return drawNotice(ui, act, view, reads, {
        title: 'No map',
        lines: ['This repository has no wayfinder map yet.'],
        command: '/wayfinder <your idea>',
      })
    case 'unrecognized':
      return drawFailure(ui, act, view, reads, {
        title: `Unknown tracker: ${view.declared ?? 'none declared'}`,
        why: UNKNOWN_TRACKER_WHY,
        document: TRACKER_DOCUMENT,
        retry: UNKNOWN_TRACKER_RETRY,
        hasRing: false,
      })
    case 'failure':
      return drawFailure(ui, act, view, reads, adviceOn(view.failure, reads.pulse.periodMs))
    case 'map':
      return (
        <Box flexDirection="column" gap={1} paddingX={1}>
          {drawHeader(ui, act, view, reads)}
          {drawTickets(ui, act, view, reads, unfolded)}
          {drawSections(ui, act, view, unfolded)}
        </Box>
      )
  }
}
