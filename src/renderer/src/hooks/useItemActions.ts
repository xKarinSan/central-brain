import { useCallback } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { findNoteAncestors } from '../lib/tree'
import { targetParentId, type DragItem, type DropTarget } from '../lib/move'
import { useVaultStore } from '../store/vaultStore'

/** Moving and duplicating items from the sidebar, with the clean-up the pages need afterwards. */
export function useItemActions(): {
  move: (item: DragItem, target: DropTarget) => Promise<void>
  duplicate: (item: DragItem) => Promise<void>
} {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const refresh = useVaultStore((s) => s.refresh)

  const move = useCallback(
    async (item: DragItem, target: DropTarget): Promise<void> => {
      const parentId = targetParentId(target)
      // A move edits the child links of the old and new parent note. If one of them is open, its
      // editor holds the old text and could write it back, so that page is left for the moved note.
      const affected = new Set<string>()
      const tree = useVaultStore.getState().tree
      if (item.kind === 'note' && tree) {
        const oldParent = findNoteAncestors(tree.notes, item.id)?.at(-1)
        if (oldParent) affected.add(oldParent)
        if (parentId) affected.add(parentId)
      }
      try {
        await window.api.vault.move(item.id, parentId)
      } catch {
        window.alert('That could not be moved.')
        return
      }
      await refresh()
      if (parentId)
        useVaultStore.setState((s) => ({ expanded: { ...s.expanded, [parentId]: true } }))
      const open = /^\/note\/([^/]+)/.exec(pathname)?.[1]
      if (open && affected.has(open)) navigate(`/note/${item.id}`)
    },
    [navigate, pathname, refresh]
  )

  const duplicate = useCallback(
    async (item: DragItem): Promise<void> => {
      try {
        const id = await window.api.vault.duplicate(item.id)
        await refresh()
        navigate(`/${item.kind}/${id}`)
      } catch {
        window.alert('That could not be duplicated.')
      }
    },
    [navigate, refresh]
  )

  return { move, duplicate }
}
