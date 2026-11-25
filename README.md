# wayfinder-pane

A Claude Code mod: a pane, in the desktop app, that follows the wayfinder maps of the
current repository (frontier, blocked tickets, decisions) and launches a ticket of the
frontier. It reads maps through a tracker port with two adapters: local markdown and
GitHub Issues. It never writes to the tracker.

Status: the pane shows a map. It opens by itself in a repository that has one, and on
`/wayfinder-pane` anywhere. It reads the tracker again by itself (a timer, the end of a turn,
a surface that attaches) and on "Refresh"; a read that fails keeps the last map, marked stale.
"Next" and "Start" copy the `/wayfinder` command, open a new session by a `claude://code/new`
link for it to be pasted in, and wait for the claim.
A convention error is counted on its row and unfolds; a tracker that cannot be read says why
and what to do; "Fix" opens a session asked to mend a local map.

## Layout

The plugin is the repository root; there is no build step.

- `.claude-plugin/plugin.json` — manifest (plugin `wayfinder-pane`).
- `hooks/hooks.json`, `hooks/register.tsx` — the hooks module (pane id `maps`): the hooks,
  and the `PaneIo` each builds from its `$`.
- `hooks/domain/` — the model, the tracker port and the rules, as pure functions.
- `hooks/local-markdown/`, `hooks/github/` — the two adapters of the port.
- `hooks/pane/` — what the pane reads (`loading.ts`, `reading.ts`, `documents.ts`) and
  draws (`drawing.tsx`, `graphics.ts`, `wording.ts`), and its gestures (`launching.ts`,
  `fixing.ts`, `copying.ts`).
- `types/index.d.ts` — the `$.state` contract, self-contained; `hooks/pane/view.ts` checks
  it against the domain model.
- `tests/*.test.ts(x)` — run by `claude plugin test`.
- `docs/manual-checks.md` — what is checked by hand in the desktop app.
- `.claude-plugin/types/` — the API declarations, written by the engine at each load
  (ignored by git; `tsconfig.json` extends the one laid there).

## Loading

In `env` of `~/.claude/settings.json`:

```json
"CLAUDE_CODE_PLUGIN_DIRS": "~/Work/Perso/pgoergler/projects/Claude/wayfinder-pane",
"CLAUDE_CODE_PLUGIN_DIR_WATCH": "1"
```

Every session started afterwards loads the mod and hot-reloads it on save. Work happens
directly in this folder.

## Checks

```bash
npm install
npm run check   # claude plugin validate, tsc, claude plugin test
```

`tsc` needs `.claude-plugin/types/`, which exists once a session has loaded the mod from
this folder. TypeScript 5.4 or newer is required (the repository's own, not a global one).
Commit only what passes `npm run check`.
