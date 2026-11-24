export type AdapterChoice =
  | { kind: 'local-markdown' }
  | { kind: 'github' }
  /** `declared` is the tracker the document names, `null` when it has no title. */
  | { kind: 'unrecognized'; declared: string | null }

const ADAPTERS: Record<string, AdapterChoice> = {
  'local markdown': { kind: 'local-markdown' },
  github: { kind: 'github' },
}

/**
 * The adapter a repository asks for, read from the title of its
 * `docs/agents/issue-tracker.md` (`null` when the document is absent).
 * An unknown tracker is never replaced by a default.
 */
export const chooseAdapter = (trackerDocument: string | null): AdapterChoice => {
  if (trackerDocument === null) return { kind: 'local-markdown' }

  const title = trackerDocument
    .split(/\r?\n/)
    .find(line => line.startsWith('# '))
    ?.slice(2)
    .trim()
  if (title === undefined) return { kind: 'unrecognized', declared: null }

  const declared = /^issue tracker:\s*(.+)$/i.exec(title)?.[1] ?? title

  return (
    ADAPTERS[declared.toLowerCase().replace(/\s+/g, ' ')] ?? { kind: 'unrecognized', declared }
  )
}
