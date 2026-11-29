import type { Node as PmNode } from '@tiptap/pm/model'

export interface TocEntry {
  level: number
  text: string
  /** Position of the heading in the document. */
  pos: number
}

/** The levels a table of contents lists. */
export const TOC_LEVELS = [1, 2, 3]

/** The page's headings, in order, as the entries of a table of contents. Empty headings are skipped. */
export function collectHeadings(doc: PmNode): TocEntry[] {
  const entries: TocEntry[] = []
  doc.descendants((node, pos) => {
    if (node.type.name !== 'heading') return true
    const level = node.attrs.level as number
    const text = node.textContent.trim()
    if (text && TOC_LEVELS.includes(level)) entries.push({ level, text, pos })
    return false
  })
  return entries
}
