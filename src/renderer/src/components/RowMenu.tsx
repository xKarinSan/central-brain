import { useEffect, useRef, useState } from 'react'
import { useItemActions } from '../hooks/useItemActions'
import type { DragItem } from '../lib/move'
import { MoreIcon } from './Icons'
import { useMoveDialog } from './MoveDialog'

/**
 * The "..." button of a sidebar row: Duplicate and Move to. The menu is placed with fixed
 * coordinates so the sidebar's scrolling list cannot clip it.
 */
export function RowMenu({ item, title }: { item: DragItem; title: string }): React.JSX.Element {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const { duplicate } = useItemActions()
  const openMove = useMoveDialog()

  useEffect(() => {
    if (!at) return
    const onDown = (e: MouseEvent): void => {
      const target = e.target as Node
      if (!menu.current?.contains(target) && !button.current?.contains(target)) setAt(null)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setAt(null)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [at])

  const itemClass = 'block w-full rounded-md px-3 py-1.5 text-left text-sm hover:bg-neutral-100'
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={`Actions for ${title}`}
        aria-haspopup="menu"
        aria-expanded={!!at}
        title="More actions"
        onClick={(e) => {
          e.stopPropagation()
          if (at) return setAt(null)
          const rect = e.currentTarget.getBoundingClientRect()
          setAt({ x: Math.min(rect.left, window.innerWidth - 170), y: rect.bottom + 2 })
        }}
        className={`mr-1 shrink-0 rounded p-0.5 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900 focus:opacity-100 group-hover:opacity-100 ${
          at ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <MoreIcon />
      </button>
      {at && (
        <div
          ref={menu}
          role="menu"
          style={{ left: at.x, top: at.y }}
          className="fixed z-50 w-40 rounded-lg border border-neutral-200 bg-white p-1 shadow-lg"
        >
          <button
            role="menuitem"
            className={itemClass}
            onClick={() => {
              setAt(null)
              void duplicate(item)
            }}
          >
            Duplicate
          </button>
          <button
            role="menuitem"
            className={itemClass}
            onClick={() => {
              setAt(null)
              openMove(item, title)
            }}
          >
            Move to…
          </button>
        </div>
      )}
    </>
  )
}
