/** A `Key: value` line of the header, its key folded for comparison. */
export interface HeaderLine {
  key: string
  value: string
}

/**
 * What the adapter reads of a markdown file: its H1, the `Key: value` lines
 * above its first `##` section, and the body of each `##` section.
 */
export interface MarkdownDocument {
  title: string | null
  header: HeaderLine[]
  sections: { heading: string; body: string }[]
}

const FENCE = /^\s*(```|~~~)/
const HEADING = /^(#{1,2})\s+(.*?)\s*#*\s*$/
const HEADER_LINE = /^(\p{L}[\p{L} '’-]*?)\s*:(?!\/\/)\s*(.*)$/u

/** Case, surrounding blanks and doubled blanks never tell two keys apart. */
export const fold = (text: string): string =>
  text.trim().replace(/\s+/g, ' ').toLowerCase()

/** A value as written, without the backticks that may dress it. */
export const undressed = (value: string): string => value.replaceAll('`', '').trim()

export const parseDocument = (content: string): MarkdownDocument => {
  const document: MarkdownDocument = { title: null, header: [], sections: [] }
  let isFenced = false
  let body: string[] | null = null

  const closeSection = (): void => {
    const section = document.sections.at(-1)
    if (section !== undefined && body !== null) section.body = body.join('\n').trim()
    body = null
  }

  for (const line of content.split(/\r?\n/)) {
    if (FENCE.test(line)) isFenced = !isFenced
    const heading = isFenced ? null : HEADING.exec(line)

    if (heading !== null) {
      const [, marks = '', text = ''] = heading
      closeSection()
      if (marks === '#') {
        document.title ??= text
      } else {
        document.sections.push({ heading: fold(text), body: '' })
        body = []
      }
      continue
    }

    if (body !== null) {
      body.push(line)
      continue
    }
    if (isFenced || document.sections.length > 0) continue

    const headerLine = HEADER_LINE.exec(line)
    if (headerLine !== null) {
      const [, key = '', value = ''] = headerLine
      document.header.push({ key: fold(key), value: value.trim() })
    }
  }
  closeSection()

  return document
}

export const sectionOf = (document: MarkdownDocument, heading: string): string | null =>
  document.sections.find(section => section.heading === fold(heading))?.body ?? null

/** The values written under one of `keys`, in the order of the file. */
export const valuesOf = (document: MarkdownDocument, keys: readonly string[]): string[] => {
  const folded = keys.map(fold)

  return document.header.filter(line => folded.includes(line.key)).map(line => line.value)
}
