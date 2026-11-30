import { useState } from 'react'
import { canMove, type DragItem, type DropTarget } from '../lib/move'
import { useVaultStore } from '../store/vaultStore'
import { useItemActions } from './useItemActions'

/** What is being dragged now. A drag's data cannot be read while it moves over a target. */
let dragging: DragItem | null = null

/** Props that make a sidebar row draggable as `item`. */
export function dragProps(item: DragItem): {
  draggable: true
  onDragStart: (e: React.DragEvent) => void
  onDragEnd: () => void
} {
  return {
    draggable: true,
    onDragStart: (e) => {
      e.stopPropagation()
      dragging = item
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('application/x-central-brain-item', JSON.stringify(item))
    },
    onDragEnd: () => {
      dragging = null
    }
  }
}

/**
 * Makes an element a place to drop to. `over` is true while an item that can really move there is
 * held over it; items that cannot (itself, its own subtree, the wrong kind) are not accepted.
 */
export function useDropTarget(target: DropTarget | null): {
  over: boolean
  props: {
    onDragOver: (e: React.DragEvent) => void
    onDragLeave: (e: React.DragEvent) => void
    onDrop: (e: React.DragEvent) => void
  }
} {
  const tree = useVaultStore((s) => s.tree)
  const { move } = useItemActions()
  const [over, setOver] = useState(false)
  const accepts = (): boolean => !!target && !!dragging && !!tree && canMove(tree, dragging, target)

  return {
    over,
    props: {
      onDragOver: (e) => {
        if (!accepts()) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setOver(true)
      },
      onDragLeave: (e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
      },
      onDrop: (e) => {
        setOver(false)
        if (!accepts() || !target || !dragging) return
        e.preventDefault()
        e.stopPropagation()
        const item = dragging
        dragging = null
        void move(item, target)
      }
    }
  }
}
