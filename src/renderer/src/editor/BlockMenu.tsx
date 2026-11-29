import type { Editor } from '@tiptap/core'
import { useEffect, useState } from 'react'
import {
  BLOCK_KINDS,
  deleteBlock,
  duplicateBlock,
  isConvertible,
  isDuplicable,
  turnInto
} from './blockTypes'

/** Sent by the block grip when it is clicked. */
export const BLOCK_MENU_EVENT = 'cb-block-menu'

export interface BlockMenuDetail {
  /** The position of the block the grip is next to. */
  pos: number
  /** Where the grip is, so the menu opens beside it. */
  left: number
  top: number
}

/**
 * The menu that opens when the block grip is clicked: Turn into (for text blocks), Duplicate and
 * Delete. Dragging the grip still moves the block.
 */
export function BlockMenu({ editor }: { editor: Editor }): React.JSX.Element | null {
  const [menu, setMenu] = useState<BlockMenuDetail | null>(null)

  useEffect(() => {
    const open = (e: Event): void => setMenu((e as CustomEvent<BlockMenuDetail>).detail)
    window.addEventListener(BLOCK_MENU_EVENT, open)
    return () => window.removeEventListener(BLOCK_MENU_EVENT, open)
  }, [])

  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    const onDown = (e: MouseEvent): void => {
      if (!(e.target as HTMLElement).closest('[data-block-menu]')) close()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', close, true)
    }
  }, [menu])

  if (!menu) return null
  const node = editor.state.doc.nodeAt(menu.pos)
  if (!node) return null

  const row =
    'flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm text-neutral-800 hover:bg-neutral-100'
  const act = (fn: () => void) => (): void => {
    fn()
    setMenu(null)
  }

  return (
    <div
      data-block-menu
      onMouseDown={(e) => e.preventDefault()}
      style={{ left: menu.left, top: menu.top }}
      className="fixed z-30 w-[200px] rounded-lg border border-neutral-200 bg-white p-1 shadow-lg"
    >
      {isConvertible(node) && (
        <>
          <div className="px-2 pt-1 pb-0.5 text-xs font-semibold text-neutral-500">Turn into</div>
          {BLOCK_KINDS.map(({ kind, label, icon }) => (
            <button
              key={kind}
              className={row}
              onClick={act(() => turnInto(editor, kind, menu.pos))}
            >
              <span className="w-6 text-center text-xs font-semibold text-neutral-500">{icon}</span>
              {label}
            </button>
          ))}
          <div className="my-1 h-px bg-neutral-200" />
        </>
      )}
      {isDuplicable(node) && (
        <button className={row} onClick={act(() => duplicateBlock(editor, menu.pos))}>
          <span className="w-6 text-center text-xs text-neutral-500">⧉</span>Duplicate
        </button>
      )}
      <button className={`${row} text-red-600`} onClick={act(() => deleteBlock(editor, menu.pos))}>
        <span className="w-6 text-center text-xs">✕</span>Delete
      </button>
    </div>
  )
}
