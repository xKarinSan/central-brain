import { forwardRef, useEffect, useImperativeHandle, useState } from 'react'
import type { SlashItem } from './slashItems'

export interface SlashMenuHandle {
  onKeyDown: (event: KeyboardEvent) => boolean
}

interface Props {
  items: SlashItem[]
  command: (item: SlashItem) => void
  rect: DOMRect | null
}

/** The "Basic blocks" popup from design 02. Keyboard: arrows and Enter; Esc closes via the suggestion. */
export const SlashMenu = forwardRef<SlashMenuHandle, Props>(function SlashMenu(
  { items, command, rect },
  ref
) {
  const [selected, setSelected] = useState(0)
  useEffect(() => setSelected(0), [items])

  useImperativeHandle(ref, () => ({
    onKeyDown: (event) => {
      if (items.length === 0) return false
      if (event.key === 'ArrowDown') setSelected((s) => (s + 1) % items.length)
      else if (event.key === 'ArrowUp') setSelected((s) => (s - 1 + items.length) % items.length)
      else if (event.key === 'Enter') command(items[selected])
      else return false
      return true
    }
  }))

  if (!rect) return null
  // Open below the caret, or above it when there is more room there (near the window bottom).
  const below = window.innerHeight - rect.bottom - 12
  const above = rect.top - 12
  const flip = below < 320 && above > below
  const position = flip
    ? {
        left: rect.left,
        bottom: window.innerHeight - rect.top + 6,
        maxHeight: Math.min(420, above)
      }
    : { left: rect.left, top: rect.bottom + 6, maxHeight: Math.min(420, below) }
  return (
    <div
      className="fixed z-50 w-72 overflow-y-auto rounded-xl border border-neutral-200 bg-white p-1.5 shadow-lg"
      style={position}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="px-2 py-1 text-xs font-medium text-neutral-500">Basic blocks</div>
      {items.length === 0 && <div className="px-2 py-2 text-sm text-neutral-400">No results</div>}
      {items.map((item, i) => (
        <button
          key={item.title}
          className={`flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm ${i === selected ? 'bg-neutral-100' : ''}`}
          onMouseEnter={() => setSelected(i)}
          onClick={() => command(item)}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-md border border-neutral-200 bg-white text-xs font-semibold text-neutral-600">
            {item.icon}
          </span>
          {item.title}
        </button>
      ))}
    </div>
  )
})
