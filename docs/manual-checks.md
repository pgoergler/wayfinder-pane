# Manual checks

Replayed in the desktop app before each version. Automated tests (`claude plugin test`)
cover the pane's tree, never the app's real rendering.

## Loading

- [x] In a repository without a map, a new session opens no pane; `/wayfinder-pane` opens
      one titled `Wayfinder`, reading `No map`.
- [x] Saving `hooks/register.tsx` reloads the mod in an open session, with nothing typed.
- [ ] `npm install` (a change under `node_modules/`) reloads nothing.

## Opening

- [x] In a repository with a map, a new session opens the pane by itself; it is placed
      once the app attaches (`session.attach`), not before.
- [x] The pane closed by "Close" stays closed through the timer, a change of session and a
      reload of the mod (save a file of the mod); `/wayfinder-pane` opens it again.
- [ ] **Open defect, not of the mod** — the close mark of the pane's tab closes no mod pane
      on Paul's machine (desktop app 6.28899.6, Claude Code 2.1.330): not this mod's, not a
      bare probe's, not an official mod's. No `ui.close` reaches the hooks and `$.ui.panes()`
      keeps the pane. "Close" stands in for it. To compare with another version of the app
      and report to Anthropic.
- [x] The map shown is the one last selected in this repository, in a new session too.
- [ ] `docs/agents/issue-tracker.md` titled with an unknown tracker: the pane opens on
      `Unknown tracker: <name>`.

Seen by Paul on 2026-11-27: the lines checked above. Hot reload was replayed in five cases
(an imported module saved; a save that does not compile, then mended; a session in the
background; a session in the middle of a turn; a file created after its importer): each
reloaded with nothing typed. The defect noted under "Launching" on 2026-11-25 was not
reproduced and its cause is not known. A save that does not compile is announced nowhere in
the app: the mod stays on its last version, silently, until a save compiles.

## Appearance

On each map of a repository that has several:

- [x] One row per ticket, by number: state dot (green checked, orange half, grey dashed,
      red barred; red triangle for a ticket in error), number, title, and at the right what
      explains the row. A row done is dimmed. Readable in light and in dark.
- [x] A click on a title opens the file of the ticket in the app's file pane.
- [x] Hovering a row greys it; "Start" appears on a ready ticket alone, and nothing moves.
- [x] The selector names each map with its state; the badge shows the state of the map on
      show; the segmented bar has one segment per ticket, pulsing for those in progress.
- [x] The three cards (violet, pink, teal) unfold by their chevron; a link inside
      `Not yet specified` or `Out of scope` opens its file.
- [ ] A click on a document opens it; a folder and a missing document are plain text.
- [ ] "Refresh" shows a change made on disk (close a ticket by hand, then put it back).

Seen by Paul on 2026-11-27, on the three maps of a repository: the five lines checked.
Not verified: the documents card on a map that has documents, and "Refresh" by itself.

## Refreshing

Automated tests move a simulated clock; the app's own timer and its events are checked here.

- [ ] With the pane open on a local map, a ticket closed by hand in an editor shows within
      5 s, nothing pressed; a map created in another folder joins the selector within 60 s.
- [ ] In a repository without a map, charting one (`/wayfinder <idea>`) makes the pane
      appear by itself, at the end of the turn or within 60 s.
- [ ] The ring at the right of "Refresh" fills over 5 s on a local map and starts again
      empty at each read; the caption reads `live`.
- [ ] The pane does not flicker or lose its scroll position when the timer redraws it.
- [ ] Leaving the session for another and coming back: the map is current at once
      (`session.attach`). Whether the app reports the pane as not placed meanwhile
      (`$.ui.panes()`, which suspends the timer) is not known: note what the debug log shows.
- [ ] The pane closed by its close mark: nothing is read any more (no `git ls-files` in the
      debug log) until `/wayfinder-pane`.
- [ ] A stale map: rename `.git` away while the pane is open, press "Refresh". A red-bordered
      banner reads `Tracker unreachable`, the message of git and the time of the last read;
      "Next" is a dimmed frame, no "Start" on hover, the caption reads `retrying`. Put `.git`
      back: the banner goes within 5 s.

Seen on 2026-11-27 on Paul's screenshots of a throwaway map: a ticket closed by hand read
done and the ticket it blocked read ready, nothing pressed (the 5 s not timed); the ring at
several fills and the caption `live`. Not verified: a new map joining the selector, a map
charted in a repository without one, flicker and scroll, `session.attach`, the closed pane
reading nothing, the stale map.

## Launching

Automated tests check the exact command and link, the tickets "Start" is offered on, and the
delay on a simulated clock. What the app does with them is checked here, on a throwaway map.

The app takes the prompt of a link as plain text: `/wayfinder …` sent in `q` reached the
session as `／wayfinder …` (U+FF0F) and the skill was not run. So the command is copied and
the link carries no prompt: pasted in the new session, it runs as a command (seen by Paul on
2026-11-25, app 2.1.330, the transcript opening on `<command-name>/wayfinder</command-name>`).

- [x] "Start", revealed by hovering a `ready` ticket, says `Command copied: paste it in the
      new session, then press Enter`, opens the app's dialog confirming the folder, then a
      new session in the same folder, without a worktree, its prompt empty.
- [x] Pasted there and sent, `/wayfinder <map> <ticket>` runs as the command: the skill
      loads, with the accents and quotes of a map path intact.
- [x] The row reads `starting…` in place of `HITL` / `AFK` right after the press; once the
      new session claims the ticket, the row turns `in progress` with the claimant, within
      5 s on a local map.
- [ ] "Next" copies `/wayfinder <map>` and opens a session with an empty prompt;
      `starting…` shows at its right until a ticket of the map is newly claimed.
- [ ] Pressed again while `starting…` (dialog refused, command never pasted), "Start" copies
      and opens the link again: there is no cancelling.
- [ ] Left unclaimed for 5 minutes, the row reads `not claimed after 5 min` in red and
      "Start" is still offered; "Refresh" clears the message.

Seen by Paul on 2026-11-25 (local map, a throwaway one), before the command was copied
instead of sent in the link: the session opening in the same folder without a worktree, and
`starting…` giving way to the claim. A session
already open kept the earlier version of the mod, hot reload notwithstanding; a new session
ran the new one.

Seen on 2026-11-27 on Paul's screenshots (throwaway map, app 6.28899.6): "Start" opened a
session in the same folder; the command pasted there ran as the skill
(`/mattpocock-skills:wayfinder <map> <ticket>`), the ticket was claimed (`Assignee:`) and the
row read in progress with its claimant, the map `in progress`. The path held no accent or
quote. Not verified: "Next", a second press while `starting…`, the failure after 5 minutes.

## Errors and "Fix"

Automated tests check the tree of each screen and the exact prompt of "Fix". Seen here: how
it reads, and what the app does with the link. "Fix" is tried on a throwaway map.

- [x] A ticket in error: red triangle, no state, no "Start"; at its right `N error(s)` in red
      and a chevron. The chevron unfolds the rules it breaks under the row, dimmed, one per
      line; the file is not repeated.
- [x] A map in error: a row `MAP.md` at the head of the tickets, `··` for a number, same
      triangle, count and chevron; in the header a red badge `N errors` (map and tickets) at
      the left of the state of the map.
- [x] A blocker that cannot be read: the row reads `blocked by 02, 1 unreadable reference`,
      in full.
- [x] `docs/agents/issue-tracker.md` titled with an unknown tracker: centred screen, large
      triangle, `Unknown tracker: <name>`, the two trackers read, a link that opens the
      document, "Refresh", `Read again when the document changes.`, no ring.
- [x] A tracker titled GitHub in a folder that is no GitHub repository: `Tracker unreachable`,
      the exact message of `gh` in a code block, "Refresh", `Trying again every 30 s.`, the ring.
- [ ] `gh` signed out (`gh auth logout`, then `gh auth login` to mend): `GitHub CLI is not
      signed in`, the message of `gh`, `gh auth login` and "Copy"; "Copy" puts the command on
      the clipboard and a toast reads `Command copied`.
- [ ] `gh` not on the `PATH`, and a rate limit: never produced on a real machine so far.
- [x] "Fix" shows at the right of "Refresh" on a local map in error, on no other screen. It
      opens the app's dialog confirming the folder, then a new session whose prompt names the
      map, lists each error (file, rule) and ends on the "Wayfinding operations" section,
      whole (the link is several kilobytes long).
- [ ] After the press, a dimmed frame `fixing…` takes the place of "Fix"; once the session
      mended the map, badge, rows in error and `fixing…` go together, within 5 s.
- [ ] Nothing mended after 5 minutes: "Fix" is offered again.

Seen by Paul on 2026-11-25, in three throwaway folders: the six checked lines ("the 3 are
ok", "Fix pressed, it is ok"). Not reported in detail: `fixing…` and its end. A link whose
prompt starts with a command of the mod (`/wayfinder-pane`) was prefilled by the app with a
space after the slash; the links of the mod were not seen to do so.

Seen on 2026-11-27 on a throwaway map in error: after "Fix" and its session, the pane showed
no error and no "Fix"; on disk the ticket was aligned (`Status: open`, `Bloqué par: —`) and
`docs/agents/issue-tracker.md` held "Wayfinding operations". Not verified: the frame
`fixing…` itself, "Fix" offered again after 5 minutes, `gh` signed out, `gh` off the `PATH`,
a rate limit.

## GitHub

The adapter is tested on recorded answers only. On a repository whose
`docs/agents/issue-tracker.md` is titled `# Issue tracker: GitHub`, with a real map:

- [ ] The map reads as GitHub shows it: tickets, types, claims, blockers, closed blockers kept.
- [ ] The light query "every map" answers `assignees { totalCount }` and
      `issueDependenciesSummary { blockedBy }` on real tickets (its cost, 1 point, and its
      validity were measured on a repository without a map).
- [ ] **Not verified — does the `ETag` move when a ticket is claimed?** Assign a ticket of
      the map on GitHub (nothing else changed) and watch the pane: the row must turn
      `in progress` within 30 s. Or by hand: `gh api -i 'repos/{owner}/{repo}/issues/<map>/sub_issues?per_page=100'`
      before and after the assignment, and compare the `Etag` headers. If it does not move,
      the planned fallback is a full read at each poll: in `hooks/pane/loading.ts`, a poll
      of the GitHub tracker then calls `forget()` as a forced read does (480 points an hour
      instead of about 60). No GitHub repository holds a map yet: this was never observed.
- [ ] The timer on GitHub: the ring fills over 30 s; the debug log shows one `gh api`
      (the conditional request) every 30 s, and the listing of the maps every 5 min.
- [ ] A rate limit, if one is ever met: note the exit code, `stderr` and headers of `gh`.
      The form the adapter recognizes is assumed from GitHub's documentation.

Not verified on 2026-11-27: the whole section. No GitHub repository holds a map.
