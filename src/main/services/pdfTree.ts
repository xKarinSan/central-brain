import { zipSync } from 'fflate'
import type { VaultIndex } from '../../shared/api'
import { safeFileName } from './exportMarkdown'

/** One PDF of the export: which note it comes from and where it goes in the zip. */
export interface PdfEntry {
  id: string
  title: string
  /** Zip path, with `/` separators: `Parent/main.pdf`, `Parent/Child/main.pdf`... */
  path: string
}

/**
 * The PDFs of a page and its live descendants, laid out as the page tree: every page has a folder
 * named after it holding its own `main.pdf` and the folders of its children. Names are made safe
 * for any file system, and siblings that would collide get " (2)", " (3)"... (compared ignoring
 * case). Pages in the trash, and everything under them, are left out. Parents come before their
 * children, siblings in title order.
 */
export function planPdfTree(index: VaultIndex, rootId: string): PdfEntry[] {
  const root = index[rootId]
  if (!root || root.type !== 'note') throw new Error(`Unknown note: ${rootId}`)
  const out: PdfEntry[] = []

  const walk = (id: string, folder: string): void => {
    out.push({ id, title: index[id].title, path: `${folder}/main.pdf` })
    const children = Object.entries(index)
      .filter(([, item]) => item.type === 'note' && item.parent === id && !item.deleted)
      .sort(
        ([ia, a], [ib, b]) => a.title.localeCompare(b.title) || (ia < ib ? -1 : ia > ib ? 1 : 0)
      )
    const taken = new Set<string>()
    for (const [childId, child] of children) {
      const name = uniqueName(safeFileName(child.title), taken)
      walk(childId, `${folder}/${name}`)
    }
  }
  walk(rootId, safeFileName(root.title))
  return out
}

/** `name`, or `name (2)`, `name (3)`... when a sibling already uses it. Remembers what it hands out. */
function uniqueName(name: string, taken: Set<string>): string {
  let candidate = name
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${name} (${n})`
  taken.add(candidate.toLowerCase())
  return candidate
}

/** A zip file holding the given files. PDFs are compressed already, so they are stored. */
export function buildZip(files: { path: string; data: Uint8Array }[]): Uint8Array {
  const entries: Record<string, Uint8Array> = {}
  for (const file of files) entries[file.path] = file.data
  return zipSync(entries, { level: 0 })
}
