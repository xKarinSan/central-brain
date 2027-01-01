import { useEffect, useRef, useState } from 'react'
import { useItemActions } from '../hooks/useItemActions'
import { useTabActions } from '../hooks/useTabs'
import type { DragItem } from '../lib/move'
import { CopyLinkButton } from './CopyLinkButton'
import { MoreIcon } from './Icons'
import { useMoveDialog } from './MoveDialog'

/**
 * The "..." button of a sidebar row: Copy link, Duplicate and Move to. The menu is placed with fixed
 * coordinates so the sidebar's scrolling list cannot clip it.
 */
export function RowMenu({
  item,
  title,
  extra
}: {
  item: DragItem
  title: string
  /** More buttons shown beside the menu button (for example "new diagram"). */
  extra?: React.ReactNode
}): React.JSX.Element {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const { duplicate } = useItemActions()
  const { openInNewTab } = useTabActions()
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
  // The buttons float over the end of the row on hover, so they take no width from the title.
  return (
    <span
      className={`pointer-events-none absolute inset-y-0 right-1 z-10 flex items-center focus-within:opacity-100 group-hover:opacity-100 ${
        at ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <span className="pointer-events-auto flex items-center gap-0.5 rounded-md bg-neutral-200 px-0.5">
        {extra}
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
            setAt({ x: Math.min(rect.left, window.innerWidth - 186), y: rect.bottom + 2 })
          }}
          className="shrink-0 rounded p-0.5 text-neutral-500 hover:bg-neutral-300 hover:text-neutral-900"
        >
          <MoreIcon />
        </button>
        {at && (
          <div
            ref={menu}
            role="menu"
            style={{ left: at.x, top: at.y }}
            className="fixed z-50 w-44 rounded-lg border border-neutral-200 bg-white p-1 shadow-lg"
          >
            <button
              role="menuitem"
              className={itemClass}
              onClick={() => {
                setAt(null)
                openInNewTab(`/${item.kind}/${item.id}`)
              }}
            >
              Open in new tab
            </button>
            <CopyLinkButton type={item.kind} id={item.id} className={itemClass} icon={false} />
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
      </span>
    </span>
  )
}
