import type { NoteNode, ProjectNode, VaultTree } from '@shared/api'
import { findNote, findNoteAncestors, findProject, projectPathTo } from './tree'

export type ItemKind = 'note' | 'diagram' | 'project'

/** What is being dragged or moved. */
export interface DragItem {
  id: string
  kind: ItemKind
}

/** Where it can land: on a note or project row, or on the top level of the notes or projects. */
export type DropTarget =
  | { kind: 'note'; id: string }
  | { kind: 'project'; id: string }
  | { kind: 'notes-root' }
  | { kind: 'projects-root' }

/** The id of the current parent, null at the top level, undefined when the item is not in the tree. */
function parentOf(tree: VaultTree, item: DragItem): string | null | undefined {
  if (item.kind === 'note') {
    const path = findNoteAncestors(tree.notes, item.id)
    return path ? (path[path.length - 1] ?? null) : undefined
  }
  if (item.kind === 'diagram') {
    const diagram = tree.diagrams.find((d) => d.id === item.id)
    return diagram ? diagram.projectId : undefined
  }
  const path = projectPathTo(tree.projects, item.id)
  return path ? (path[path.length - 1] ?? null) : undefined
}

const inNotes = (node: NoteNode | null, id: string): boolean =>
  !!node && (node.id === id || findNote(node.children, id) !== null)
const inProjects = (node: ProjectNode | null, id: string): boolean =>
  !!node && (node.id === id || findProject(node.children, id) !== null)

/**
 * True when dropping `item` on `target` is a real move: a note goes under another note or to the
 * top, a project under another project or to the top, a diagram into a project; never into itself
 * or into what it contains, and never where it already is.
 */
export function canMove(tree: VaultTree, item: DragItem, target: DropTarget): boolean {
  const parent = parentOf(tree, item)
  if (parent === undefined) return false
  if (item.kind === 'note') {
    if (target.kind === 'notes-root') return parent !== null
    if (target.kind !== 'note') return false
    return target.id !== parent && !inNotes(findNote(tree.notes, item.id), target.id)
  }
  if (item.kind === 'diagram') {
    return target.kind === 'project' && target.id !== parent
  }
  if (target.kind === 'projects-root') return parent !== null
  if (target.kind !== 'project') return false
  return target.id !== parent && !inProjects(findProject(tree.projects, item.id), target.id)
}

/** One choice in the "Move to" list. */
export interface MoveChoice {
  label: string
  depth: number
  target: DropTarget
}

/** Everywhere `item` can be moved to, as an indented list for the "Move to" dialog. */
export function moveChoices(tree: VaultTree, item: DragItem): MoveChoice[] {
  const out: MoveChoice[] = []
  if (item.kind === 'note') {
    const root: DropTarget = { kind: 'notes-root' }
    if (canMove(tree, item, root)) out.push({ label: 'Top level', depth: 0, target: root })
    const walk = (nodes: NoteNode[], depth: number): void => {
      for (const node of nodes) {
        const target: DropTarget = { kind: 'note', id: node.id }
        if (canMove(tree, item, target)) out.push({ label: node.title, depth, target })
        walk(node.children, depth + 1)
      }
    }
    walk(tree.notes, 0)
    return out
  }
  if (item.kind === 'project') {
    const root: DropTarget = { kind: 'projects-root' }
    if (canMove(tree, item, root)) out.push({ label: 'Top level', depth: 0, target: root })
  }
  const walk = (nodes: ProjectNode[], depth: number): void => {
    for (const node of nodes) {
      const target: DropTarget = { kind: 'project', id: node.id }
      if (canMove(tree, item, target)) out.push({ label: node.title, depth, target })
      walk(node.children, depth + 1)
    }
  }
  walk(tree.projects, 0)
  return out
}

/** The id to send to `vault.move` for a target: the parent's id, or null for the top level. */
export const targetParentId = (target: DropTarget): string | null =>
  target.kind === 'note' || target.kind === 'project' ? target.id : null
