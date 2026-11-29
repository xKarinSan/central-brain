import type { ItemType, VaultTree } from '@shared/api'
import { findNote } from './tree'

export interface BookmarkRow {
  id: string
  type: ItemType
  title: string
}

/** The sidebar rows for bookmarked ids, in order. An id that is not in the tree is left out. */
export function resolveBookmarks(tree: VaultTree | null, ids: string[]): BookmarkRow[] {
  if (!tree) return []
  const rows: BookmarkRow[] = []
  for (const id of ids) {
    const note = findNote(tree.notes, id)
    if (note) {
      rows.push({ id, type: 'note', title: note.title })
      continue
    }
    const diagram = tree.diagrams.find((d) => d.id === id)
    if (diagram) rows.push({ id, type: 'diagram', title: diagram.title })
  }
  return rows
}

/** A copy of `ids` with the item `id` placed just before `before`, or last when `before` is null. */
export function moveBookmark(ids: string[], id: string, before: string | null): string[] {
  if (id === before || !ids.includes(id)) return ids
  const rest = ids.filter((x) => x !== id)
  const at = before === null ? rest.length : rest.indexOf(before)
  if (at < 0) return ids
  return [...rest.slice(0, at), id, ...rest.slice(at)]
}
