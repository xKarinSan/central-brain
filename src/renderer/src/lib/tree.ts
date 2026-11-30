import type { NoteNode, ProjectNode } from '@shared/api'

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

export function findProject(nodes: ProjectNode[], id: string): ProjectNode | null {
  for (const node of nodes) {
    if (node.id === id) return node
    const inner = findProject(node.children, id)
    if (inner) return inner
  }
  return null
}

/**
 * Ids of the projects to open so that `id` (a project or a diagram) shows in the sidebar: every
 * ancestor project, plus the diagram's own project. Null when `id` is not in the tree.
 */
export function projectPathTo(nodes: ProjectNode[], id: string): string[] | null {
  for (const node of nodes) {
    if (node.id === id) return []
    if (node.diagrams.some((d) => d.id === id)) return [node.id]
    const inner = projectPathTo(node.children, id)
    if (inner) return [node.id, ...inner]
  }
  return null
}
