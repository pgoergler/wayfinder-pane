# Manual checks

Replayed in the desktop app before each version. Automated tests (`claude plugin test`)
cover the pane's tree, never the app's real rendering.

## Loading

- [ ] In a session started after the settings were set, `/wayfinder-pane` opens a pane
      titled `Wayfinder`, reading `No map`.
- [ ] Saving `hooks/register.tsx` reloads the mod in an open session, with nothing typed.
- [ ] `npm install` (a change under `node_modules/`) reloads nothing.
