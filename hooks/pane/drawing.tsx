import type { Elements, RenderChildren } from 'claude-code'
import { mapStatus, summarizeMap } from '../domain/map-status'
import type { Ticket, WayfinderMap } from '../domain/model'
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
import { launchKey, launchStatus } from './launching'
import { resumesAt } from './rhythm'
import type { Launches, MapDocument, PaneView, Pulse, TrackerKind } from './view'
import {
  FAILURE_TITLES,
  clockTime,
  fromRoot,
  itemCount,
  markdownLink,
  resumption,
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
}

export type Section = keyof typeof SECTION_COLORS

export const sectionKey = (map: WayfinderMap, section: Section): string =>
  `${map.ref.id}:${section}`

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
 * "Refresh", then what the timer does: the ring that fills until its next
 * read, or the time a rate limit lifts, during which "Refresh" is idle.
 */
const drawRefresh = (
  ui: Desktop,
  act: PaneActions,
  view: PaneView,
  { pulse, now }: Reads,
  mood: string,
) => {
  const { Box, Text, Button, Svg } = ui
  const resetAt = resumesAt(view)

  if (resetAt !== null && now < resetAt) {
    return (
      <Box flexDirection="row" alignItems="center" gap={1}>
        {drawIdle(ui, 'Refresh')}
        <Text dimColor size="caption">
          {resumption(resetAt, now)}
        </Text>
      </Box>
    )
  }

  return (
    <Box flexDirection="row" alignItems="center" gap={1}>
      <Button key="refresh" onPress={() => act.refresh()}>
        Refresh
      </Button>
      {pulse.periodMs !== null && pulse.periodMs > 0 && (
        <Box flexDirection="row" alignItems="center" gap={1}>
          <Text dimColor size="caption">
            {mood}
          </Text>
          <Svg
            source={ring(pulse.periodMs, pulse.at)}
            alt="time to the next read"
            width={RING_SIZE}
            height={RING_SIZE}
            isInteractive
          />
        </Box>
      )}
    </Box>
  )
}

/** A screen that holds no map: what happened, then the way out. */
const drawNotice = (
  ui: Desktop,
  act: PaneActions,
  view: PaneView,
  reads: Reads,
  notice: { icon: 'ready' | 'error'; title: string; lines: string[]; command?: string },
) => {
  const { Box, Text, Svg } = ui

  return (
  <Box flexDirection="column" alignItems="center" gap={1} paddingX={1} paddingY={2}>
    <Svg source={dot(notice.icon, 28)} alt={notice.title} width={28} height={28} />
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
    {drawRefresh(ui, act, view, reads, notice.icon === 'error' ? 'retrying' : 'watching')}
  </Box>
  )
}

const drawHeader = (ui: Desktop, act: PaneActions, view: MapView, reads: Reads) => {
  const { Box, Text, Button, Select, Svg } = ui
  const { map, summaries, stale } = view
  const summary = summarizeMap(map)
  const status = mapStatus(summary)
  const done = map.tickets.length - summary.open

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
        <Box flexShrink={0}>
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
        {drawRefresh(ui, act, view, reads, stale === null ? 'live' : 'retrying')}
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
      {map.errors.map(error => (
        <Text color="error" size="caption">
          {error.file}: {error.rule}
        </Text>
      ))}
    </Box>
  )
}

const drawTickets = (ui: Desktop, act: PaneActions, view: MapView, reads: Reads) => {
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
      {byNumber.map(ticket => {
        const state = ticketState(ticket, map)
        const pastille = state?.kind ?? 'error'
        const explained = shortened(rowHint(ticket, state))
        const launched =
          state?.kind === 'ready' && view.stale === null
            ? launchStatus(reads.launches[launchKey(map, ticket)], map, reads.now)
            : null
        const hint = drawLaunch(ui, launched) ?? (
          <Text
            dimColor={state !== null}
            color={state === null ? 'error' : undefined}
            size="caption"
            wrap="truncate-end"
          >
            {explained}
          </Text>
        )

        return (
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
            {state?.kind === 'ready' && view.stale === null ? (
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
        icon: 'ready',
        title: 'Maps not read yet',
        lines: ['The tracker of this repository was not read in this session.'],
      })
    case 'no-map':
      return drawNotice(ui, act, view, reads, {
        icon: 'ready',
        title: 'No map',
        lines: ['This repository has no wayfinder map yet.'],
        command: '/wayfinder <your idea>',
      })
    case 'unrecognized':
      return drawNotice(ui, act, view, reads, {
        icon: 'error',
        title: `Unknown tracker: ${view.declared ?? 'none declared'}`,
        lines: ['docs/agents/issue-tracker.md declares a tracker this pane cannot read.'],
      })
    case 'failure':
      return drawNotice(ui, act, view, reads, {
        icon: 'error',
        title: `Tracker failure: ${view.failure.kind}`,
        lines: [view.failure.message],
      })
    case 'map':
      return (
        <Box flexDirection="column" gap={1} paddingX={1}>
          {drawHeader(ui, act, view, reads)}
          {drawTickets(ui, act, view, reads)}
          {drawSections(ui, act, view, unfolded)}
        </Box>
      )
  }
}
