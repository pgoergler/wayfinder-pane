# wayfinder-pane

A Claude Code mod: a pane, in the desktop app, that follows the wayfinder maps of the
current repository (frontier, blocked tickets, decisions) and launches a ticket of the
frontier. It reads maps through a tracker port with two adapters: local markdown and
GitHub Issues. It never writes to the tracker.

Status: bootstrap. `/wayfinder-pane` opens a pane titled `Wayfinder` that reads `No map`.

## Layout

The plugin is the repository root; there is no build step.

- `.claude-plugin/plugin.json` — manifest (plugin `wayfinder-pane`).
- `hooks/hooks.json`, `hooks/register.tsx` — the hooks module (pane id `maps`).
- `types/index.d.ts` — the `$.state` contract.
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
