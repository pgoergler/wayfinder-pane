# Manual checks

Replayed in the desktop app before each version. Automated tests (`claude plugin test`)
cover the pane's tree, never the app's real rendering.

## Loading

- [ ] In a repository without a map, a new session opens no pane; `/wayfinder-pane` opens
      one titled `Wayfinder`, reading `No map`.
- [ ] Saving `hooks/register.tsx` reloads the mod in an open session, with nothing typed.
- [ ] `npm install` (a change under `node_modules/`) reloads nothing.

## Opening

- [ ] In a repository with a map, a new session opens the pane by itself; it is placed
      once the app attaches (`session.attach`), not before.
- [ ] The pane closed by its close mark stays closed when the mod reloads (save a file of
      the mod); `/wayfinder-pane` opens it again. The `ui.close` hook cannot be raised by
      `claude plugin test`: this is its only check.
- [ ] The map shown is the one last selected in this repository, in a new session too.
- [ ] `docs/agents/issue-tracker.md` titled with an unknown tracker: the pane opens on
      `Unknown tracker: <name>`.

## Appearance

On each map of a repository that has several:

- [ ] One row per ticket, by number: state dot (green checked, orange half, grey dashed,
      red barred; red triangle for a ticket in error), number, title, and at the right what
      explains the row. A row done is dimmed. Readable in light and in dark.
- [ ] A click on a title opens the file of the ticket in the app's file pane.
- [ ] Hovering a row greys it; "Start" appears on a ready ticket alone, and nothing moves.
- [ ] The selector names each map with its state; the badge shows the state of the map on
      show; the segmented bar has one segment per ticket, pulsing for those in progress.
- [ ] The three cards (violet, pink, teal) unfold by their chevron; a link inside
      `Not yet specified` or `Out of scope` opens its file.
- [ ] A click on a document opens it; a folder and a missing document are plain text.
- [ ] "Refresh" shows a change made on disk (close a ticket by hand, then put it back).

## GitHub

The adapter is tested on recorded answers only. On a repository whose
`docs/agents/issue-tracker.md` is titled `# Issue tracker: GitHub`, with a real map:

- [ ] The map reads as GitHub shows it: tickets, types, claims, blockers, closed blockers kept.
- [ ] The light query "every map" answers `assignees { totalCount }` and
      `issueDependenciesSummary { blockedBy }` on real tickets (its cost, 1 point, and its
      validity were measured on a repository without a map).
- [ ] A rate limit, if one is ever met: note the exit code, `stderr` and headers of `gh`.
      The form the adapter recognizes is assumed from GitHub's documentation.
