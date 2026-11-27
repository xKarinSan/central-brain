import type { NoteNode } from '@shared/api'

/** Ids from the top-level note down to the direct parent of `id`, or null when `id` is not in the tree. */
export function findNoteAncestors(nodes: NoteNode[], id: string): string[] | null {
  for (const node of nodes) {
    if (node.id === id) return []
    const inner = findNoteAncestors(node.children, id)
    if (inner) return [node.id, ...inner]
  }
  return null
}

export function findNote(nodes: NoteNode[], id: string): NoteNode | null {
  for (const node of nodes) {
    if (node.id === id) return node
    const inner = findNote(node.children, id)
    if (inner) return inner
  }
  return null
}
