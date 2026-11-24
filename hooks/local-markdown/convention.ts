import {
  CLOSED_STATUSES,
  ISSUES_FOLDER,
  KEYS,
  MAP_FILE,
  MAP_LABEL,
  NEVER_WALKED,
  OPEN_STATUSES,
  RULES,
  SECTIONS,
} from './rules'

const code = (text: string): string => `\`${text}\``
const codes = (words: readonly string[]): string => words.map(code).join(', ')
const [blockedBy = '', blockedByToo = ''] = KEYS.blockers
const [claimedBy = '', claimedByToo = ''] = KEYS.claimant

export const WAYFINDING_OPERATIONS_HEADING = '## Wayfinding operations'

/**
 * The "Wayfinding operations" section of a repository's tracker document
 * (`docs/agents/issue-tracker.md`), for the local markdown tracker. The one
 * copy of the convention: it is written from the vocabulary and the rules the
 * adapter checks, so what a repository reads is what the pane enforces.
 */
export const WAYFINDING_OPERATIONS = `${WAYFINDING_OPERATIONS_HEADING}

How this repository expresses a wayfinder map in local markdown. The Wayfinder
pane reads the maps by these rules and shows every breach as an error on the
map or the ticket; it guesses nothing. Case never matters: file names, keys,
values. Everything not named here is free and never an error.

### The map

- A map is a file ${code(MAP_FILE)} (${code(MAP_FILE.toUpperCase().replace('.MD', '.md'))} is the same name) that carries the line ${code(`Label: ${MAP_LABEL}`)} above its first ${code('##')} section. A ${code(MAP_FILE)} without that line is not a map.
- Maps are looked for in the whole folder of the session. Never walked: ${codes(NEVER_WALKED)}. In a git repository, what git excludes is left out as well.
- ${RULES.mapTitle} Two maps with the same title are told apart by their folder.
- ${RULES.mapNotYetSpecified} It holds the fog; leave it empty when there is none.
- ${RULES.mapOutOfScope}
- To create a map: write the file, with ${code('## Destination')}, ${code('## Notes')}, ${code('## Decisions so far')}, ${code(`## ${SECTIONS.notYetSpecified}`)} and ${code(`## ${SECTIONS.outOfScope}`)}.

### The tickets

- The tickets of a map are the files ${code('NN-<slug>.md')} of the ${code(`${ISSUES_FOLDER}/`)} folder next to it. ${code('NN')} is the ticket's number.
- ${RULES.ticketTitle} A leading ${code('NN — ')} that repeats the number is not part of the title.
- The header is the ${code('Key: value')} lines between the H1 and the first ${code('##')} section, one per line:

\`\`\`markdown
# 07 — <title>

Type: \`wayfinder:grilling\`
Status: open
${claimedBy}: —
${blockedBy}: 03, 05

## Question

<the decision or investigation this ticket resolves>
\`\`\`

- ${RULES.headerOnce}
- ${RULES.typeRequired} ${RULES.typeForm} ${RULES.typeMode} A task without a suffix is of unknown mode.
- ${RULES.statusRequired} ${RULES.statusValue} ${code('in-progress')} and ${code('blocked')} are never written: they are computed. A ticket ruled out of scope is closed, and the ${code(`## ${SECTIONS.outOfScope}`)} section of the map says why.
- ${RULES.blockersRequired} ${RULES.blockersKey}
- ${RULES.blockerList} A blocker of the same map is written by its number or by its file name; a blocker outside the map by a path, relative to the ticket's file, to a markdown file that has an H1 and a ${code('Status:')} line. A reference that cannot be resolved is not an error: it is shown as written, and it blocks.
- ${RULES.blockerHistory}
- ${RULES.claimKey} ${RULES.claimValue} The line may be absent. It is ignored on a closed ticket.

### Operations

- **Claim a ticket**: write ${code(`${claimedBy}: <who>`)} (or ${code(`${claimedByToo}: <who>`)}), first, before any work. ${code('Status:')} stays open.
- **Block a ticket**: list its blockers under ${code(`${blockedBy}:`)} (or ${code(`${blockedByToo}:`)}). A ticket is unblocked when every blocker reads closed.
- **Resolve a ticket**: append the answer under ${code('## Comments')} as ${code('### Résolution — <date>')} (advice, not a checked rule), set ${code(`Status: ${CLOSED_STATUSES[0]}`)}, and add one line to ${code('## Decisions so far')} of the map.
- **Find the frontier**: the tickets whose status is one of ${codes(OPEN_STATUSES)}, unclaimed, with every blocker closed.
`
