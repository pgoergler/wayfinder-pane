import type { Tree } from '../fake-fs'

/**
 * The scenario of the port's contract test, as a local markdown tree: one
 * map, four tickets, one claimed, one closed, three blockings. It is the
 * scenario recorded on GitHub by the probe (`wayfinder-probe`, issues 1 to 5).
 * It is also the reference map of the convention: conforming, and minimal.
 */
export const CONTRACT_MAP = '.scratch/probe/MAP.md'
export const CONTRACT_ISSUES = '.scratch/probe/issues'

export const CONTRACT_TREE: Tree = {
  [CONTRACT_MAP]: `# Carte — sonde

Label: \`wayfinder:map\`

## Destination

Sonde.

## Decisions so far

- [Recherche A](issues/02-recherche-a.md) — réponse A.

## Not yet specified

## Out of scope
`,
  [`${CONTRACT_ISSUES}/02-recherche-a.md`]: `# 02 — Recherche A

Type: \`wayfinder:research\`
Status: closed
Bloqué par: —

## Question

A ?

## Comments

### Résolution

Réponse A.
`,
  [`${CONTRACT_ISSUES}/03-grilling-b.md`]: `# 03 — Grilling B

Type: \`wayfinder:grilling\`
Status: open
Réclamé par: pgoergler
Bloqué par: 02

## Question

B ?
`,
  [`${CONTRACT_ISSUES}/04-tache-c.md`]: `# 04 — Tâche C

Type: \`wayfinder:task\`
Status: open
Bloqué par: 03

## Question

C.
`,
  [`${CONTRACT_ISSUES}/05-prototype-d.md`]: `# 05 — Prototype D

Type: \`wayfinder:prototype\`
Status: open
Bloqué par: 03, 02

## Question

D ?
`,
}
