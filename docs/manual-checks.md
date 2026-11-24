# Manual checks

Replayed in the desktop app before each version. Automated tests (`claude plugin test`)
cover the pane's tree, never the app's real rendering.

## Loading

- [ ] In a session started after the settings were set, `/wayfinder-pane` opens a pane
      titled `Wayfinder`, reading `No map`.
- [ ] Saving `hooks/register.tsx` reloads the mod in an open session, with nothing typed.
- [ ] `npm install` (a change under `node_modules/`) reloads nothing.

## GitHub

The adapter is tested on recorded answers only. On a repository whose
`docs/agents/issue-tracker.md` is titled `# Issue tracker: GitHub`, with a real map:

- [ ] The map reads as GitHub shows it: tickets, types, claims, blockers, closed blockers kept.
- [ ] The light query "every map" answers `assignees { totalCount }` and
      `issueDependenciesSummary { blockedBy }` on real tickets (its cost, 1 point, and its
      validity were measured on a repository without a map).
- [ ] A rate limit, if one is ever met: note the exit code, `stderr` and headers of `gh`.
      The form the adapter recognizes is assumed from GitHub's documentation.
