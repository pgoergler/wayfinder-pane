import type { MapRef } from '../domain/model'
import { join } from '../local-markdown/paths'
import type { FileEntry, LocalFiles } from '../local-markdown/tracker'
import type { MapDocument } from './view'

/** What a local map produces, each a folder beside its `MAP.md`. */
export const PRODUCED_FOLDERS: readonly string[] = ['research', 'notes', 'prototypes']
/** The domain documents of a repository, at its root. */
export const CONTEXT_DOCUMENT = 'CONTEXT.md'
export const DECISIONS_FOLDER = 'docs/adr'

const isAbsent = (error: unknown): boolean =>
  /failed: (ENOENT|ENOTDIR)$/.test(error instanceof Error ? error.message : String(error))

/**
 * The entries of a folder, one level, hidden ones left out. An absent folder
 * holds nothing; any other failure is the caller's to show.
 */
const entriesOf = async (
  fs: Pick<LocalFiles, 'list'>,
  root: string,
  folder: string,
): Promise<FileEntry[]> => {
  const entries = await fs.list(join(root, folder)).catch(error => {
    if (isAbsent(error)) return []
    throw error
  })

  return entries.filter(entry => !entry.name.startsWith('.'))
}

/**
 * The documents behind a map: what the map produced, when it lives in a
 * folder (`location` of a local map, `null` for a map kept on GitHub), then
 * the domain documents of the repository, an absent one named as missing.
 * A folder is listed one level deep: a sub-folder is named, not walked.
 */
export const listDocuments = async (
  fs: Pick<LocalFiles, 'list'>,
  root: string,
  location: MapRef['location'] | null,
): Promise<MapDocument[]> => {
  const documents: MapDocument[] = []

  for (const folder of location === null ? [] : PRODUCED_FOLDERS) {
    for (const entry of await entriesOf(fs, root, join(location ?? '', folder))) {
      documents.push(
        entry.kind === 'dir'
          ? { kind: 'folder', label: `${folder}/${entry.name}/` }
          : {
              kind: 'file',
              label: `${folder}/${entry.name}`,
              path: join(location ?? '', folder, entry.name),
            },
      )
    }
  }

  const atRoot = await entriesOf(fs, root, '')
  documents.push(
    atRoot.some(entry => entry.name === CONTEXT_DOCUMENT && entry.kind === 'file')
      ? { kind: 'file', label: CONTEXT_DOCUMENT, path: CONTEXT_DOCUMENT }
      : { kind: 'missing', label: CONTEXT_DOCUMENT },
  )

  const decisions = (await entriesOf(fs, root, DECISIONS_FOLDER)).filter(
    entry => entry.kind === 'file',
  )
  if (decisions.length === 0) documents.push({ kind: 'missing', label: `${DECISIONS_FOLDER}/` })
  for (const entry of decisions) {
    const path = `${DECISIONS_FOLDER}/${entry.name}`
    documents.push({ kind: 'file', label: path, path })
  }

  return documents
}
