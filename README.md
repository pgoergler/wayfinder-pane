# wayfinder-pane

A Claude Code mod (plugin): a pane, in the Claude desktop app, that follows the wayfinder
maps of the repository a session is opened in, and launches their tickets.

The pane shows, for the map on show:

- one row per ticket, by number, with its state — `done`, `in progress` (and who claimed
  it), `blocked` (and by what), `ready` (and its mode, `HITL` or `AFK`) — or its convention
  errors when it breaks the tracker's rules;
- the state of the map (`in progress`, `ready`, `blocked`, `needs charting`, `done`), a
  segmented bar with one segment per ticket, and a selector over every map of the repository;
- the `Not yet specified` and `Out of scope` sections of the map, and the documents behind
  it (`research/`, `notes/`, `prototypes/` beside a local map, `CONTEXT.md`, `docs/adr/`);
- "Next", "Start", "Refresh" and "Fix" (see [Usage](#usage)).

It reads maps through a `Tracker` port with two adapters, local markdown and GitHub Issues.
It never writes to the tracker.

## Requirements

- **macOS.** "Next", "Start" and "Fix" run `open`, and the clipboard is written with `pbcopy`.
- **The Claude desktop app** (Code tab). On any other surface the pane reads
  `Wayfinder draws in the desktop app only.`
- **The `claude` CLI**, for `npm run check` (`claude plugin validate`, `claude plugin test`).
- **Node.js and npm**, for TypeScript only (5.4 or newer, installed by `npm install`). The
  mod has no build step and no runtime dependency.
- **`git`**, to clone, and because the local markdown adapter asks `git ls-files` for the map
  files of a repository, those git ignores included.
- **`gh`, signed in** (`gh auth login`), for repositories that keep their maps on GitHub,
  and to clone this private repository over HTTPS.
- **A `/wayfinder` command** in the sessions of the repository you look at: "Next" and
  "Start" copy `/wayfinder …` for a new session to run. This repository does not ship it.

Versions: developed and seen working with the desktop app 2.1.330 and the CLI 2.1.323, Node
24. No older version was tried, so the minimum is not known.

## Install

There is no marketplace file in this repository, so `/plugin install` does not apply: the
mod is loaded from its folder.

1. Clone (the repository is private — sign in first, or use SSH):

   ```bash
   gh auth login
   ```

   ```bash
   gh repo clone pgoergler/wayfinder-pane ~/Work/wayfinder-pane
   ```

   Over SSH: `git clone git@github.com:pgoergler/wayfinder-pane.git ~/Work/wayfinder-pane`.

2. Install TypeScript:

   ```bash
   cd ~/Work/wayfinder-pane && npm install
   ```

3. Declare the folder in the `env` block of `~/.claude/settings.json` (the user's settings,
   never a project's). Merge these two keys into the file's existing `env`, with the path you
   cloned to (absolute; `~` is allowed):

   ```json
   {
     "env": {
       "CLAUDE_CODE_PLUGIN_DIRS": "~/Work/wayfinder-pane",
       "CLAUDE_CODE_PLUGIN_DIR_WATCH": "1"
     }
   }
   ```

   `CLAUDE_CODE_PLUGIN_DIRS` loads the mod in every session the desktop app starts;
   `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` reloads it when a file of the folder is saved. If
   `CLAUDE_CODE_PLUGIN_DIRS` already names other folders, add this one with a `:` between.

4. Quit and reopen the desktop app, then open a **new** session. A session that was already
   open does not load the mod.

## Check the install

1. Open a new session in a repository that holds a map (see below). The pane, titled
   `Wayfinder`, opens by itself. In a repository without a map nothing opens; type
   `/wayfinder-pane` and the pane opens on `No map`.

2. Once a session has loaded the mod, run the checks from the mod's folder:

   ```bash
   npm run check
   ```

   It runs `claude plugin validate .`, `tsc -p .` and `claude plugin test .`. `tsc` needs
   `.claude-plugin/types/`, which the engine writes when a session first loads the mod from
   this folder: run on a fresh clone before step 1, the type-check fails for lack of it.

## What the repository you look at must hold

The adapter is chosen by the title (first `# ` line) of `docs/agents/issue-tracker.md`, at
the root of the folder the session is opened in:

| `docs/agents/issue-tracker.md` | Adapter |
| --- | --- |
| absent | local markdown |
| `# Issue tracker: Local Markdown` | local markdown |
| `# Issue tracker: GitHub` | GitHub |
| any other title, or no title | none: the pane reads `Unknown tracker: <name>` |

Case does not matter, and the `Issue tracker:` prefix is optional.

### A local markdown map

- A map is a file `map.md` (`MAP.md` is the same name), anywhere under the folder of the
  session, that carries the line `Label: wayfinder:map` above its first `##` section. It has
  an H1 title, a `## Not yet specified` section and an `## Out of scope` section.
- Never walked: `.git`, `node_modules`, `vendor`, `target`, `.venv`, `__pycache__`,
  `.claude/worktrees`. A map in a folder git ignores is read like any other.
- Its tickets are the files `NN-<slug>.md` of the `issues/` folder beside it:

  ```markdown
  # 07 — <title>

  Type: `wayfinder:grilling`
  Status: open
  Assignee: —
  Blocked by: 03, 05

  ## Question
  ```

  `Type:` is `wayfinder:` then `research`, `prototype`, `grilling`, `task` or `decision`,
  with an optional `(HITL)` or `(AFK)`. `Status:` is `open`, `needs-triage`, `needs-info`,
  `ready-for-agent` or `ready-for-human` for an open ticket, `closed` or `wontfix` for a
  closed one. `Blocked by:` (or `Bloqué par:`) is required, `—` for none. `Assignee:` (or
  `Réclamé par:`) names who claimed the ticket.

The full convention is the "Wayfinding operations" section in
[hooks/local-markdown/convention.ts](hooks/local-markdown/convention.ts); "Fix" hands it to
the session it opens, to be written in `docs/agents/issue-tracker.md`.

### A GitHub map

- A map is an issue labelled `wayfinder:map`; its tickets are its sub-issues. Its body holds
  the same `## Not yet specified` and `## Out of scope` sections.
- A ticket carries one `wayfinder:<type>` label, and optionally `wayfinder:hitl` or
  `wayfinder:afk`. It is claimed by its assignees and blocked by its "blocked by"
  dependencies; closed means done.
- The repository is the one `gh` resolves from the folder of the session.

The GitHub adapter is tested on recorded answers only; no real GitHub map was read yet (see
the "GitHub" section of [docs/manual-checks.md](docs/manual-checks.md)).

## Usage

- **Selector** — names each map of the repository with its state. The map last selected in
  a repository is shown again in later sessions; with none selected, the map that most needs
  a look comes first (`in progress`, then `ready`, `blocked`, `needs charting`, `done`).
- **Next** — copies `/wayfinder <map>` and opens a new session in the same folder, its
  prompt empty: paste the command there and press Enter. `starting…` shows until a ticket of
  the map is claimed.
- **Start** — shown when hovering a `ready` ticket. The same, with
  `/wayfinder <map> <ticket>`. The row reads `starting…`, then `in progress` once the new
  session claims the ticket; unclaimed after 5 minutes, it reads `not claimed after 5 min`
  and "Start" is offered again. There is no cancelling: a second press copies and opens again.
- **Refresh** — reads the tracker now, and clears the message of a launch that failed.
- **Fix** — on a local map with convention errors only. Opens a new session asked to mend
  the map, each error listed (file, rule). Not offered on a GitHub map, nor on a stale one.
- **Close mark** — a pane closed by hand stays closed, reloads included, until
  `/wayfinder-pane`.

The pane also reads the tracker by itself, at the end of each turn of the session, when the
app comes back to the session, and on a timer:

| Tracker | Map on show | List of the maps |
| --- | --- | --- |
| local markdown | every 5 s | every 60 s |
| GitHub | every 30 s (a conditional request) | every 5 min |

A read that fails keeps the last map, marked stale, with the reason; "Next" and "Start" are
withheld until a read succeeds.

## Troubleshooting

- **No pane, and `/wayfinder-pane` is unknown.** The mod is not loaded. Check that
  `CLAUDE_CODE_PLUGIN_DIRS` is in `env` of `~/.claude/settings.json` (not a project's
  settings) and names the folder that holds `.claude-plugin/`, then open a new session.
  `claude --debug` logs why a module did not load.
- **A session already open does not show the mod, or shows an earlier version.** Open a new
  session. Hot reload was seen to miss a session that was already open.
- **`No map`.** The folder of the session holds no map the adapter recognizes. Local: the
  file must be named `map.md` and carry `Label: wayfinder:map` above its first `##`, outside
  the folders never walked. GitHub: an issue must carry the
  `wayfinder:map` label. A new local map joins the selector within 60 s.
- **`Unknown tracker: <name>`.** The title of `docs/agents/issue-tracker.md` is neither
  `Local Markdown` nor `GitHub`. Fix the title; the pane reads it again by itself.
- **`GitHub CLI not found`.** Install and sign in: `brew install gh && gh auth login`, then
  "Refresh". `gh` must be on the `PATH` of the desktop app's sessions.
- **`GitHub CLI is not signed in`.** `gh auth login` in a terminal, then "Refresh".
- **`Tracker unreachable`.** The exact message of `git` or `gh` is shown; a tracker titled
  GitHub in a folder that is no GitHub repository lands here. The pane tries again on its
  timer.
- **`GitHub rate limit reached`.** Nothing to do but wait; the pane says when reading
  resumes.
- **`npm run check` fails in `tsc` on a fresh clone.** `.claude-plugin/types/` is missing:
  open a session with the mod loaded, then run it again.

## Development

The plugin is the repository root; there is no build step. With
`CLAUDE_CODE_PLUGIN_DIR_WATCH=1`, work happens directly in this folder.

- `.claude-plugin/plugin.json` — manifest (plugin `wayfinder-pane`).
- `hooks/hooks.json`, `hooks/register.tsx` — the hooks module (pane id `maps`, command
  `/wayfinder-pane`).
- `hooks/domain/` — the model, the `Tracker` port and the rules, as pure functions.
- `hooks/local-markdown/`, `hooks/github/` — the two adapters of the port.
- `hooks/pane/` — what the pane reads (`loading.ts`, `reading.ts`, `refreshing.ts`,
  `rhythm.ts`, `documents.ts`), draws (`drawing.tsx`, `graphics.ts`, `wording.ts`), and its
  gestures (`launching.ts`, `fixing.ts`, `copying.ts`).
- `types/index.d.ts` — the `$.state` contract, self-contained; `hooks/pane/view.ts` checks
  it against the domain model.
- `tests/*.test.ts(x)` — run by `claude plugin test`.
- `docs/manual-checks.md` — what is checked by hand in the desktop app.
- `.claude-plugin/types/` — the API declarations, written by the engine at each load
  (ignored by git; `tsconfig.json` extends the one laid there).

```bash
npm run check
```

Commit only what passes `npm run check`. Automated tests cover the pane's tree, never the
app's real rendering: replay [docs/manual-checks.md](docs/manual-checks.md) in the desktop
app before each version.
