import { useEffect, useRef, useState } from 'react'
import { MAX_TABLE_SIZE } from './TableNodes'

interface Props {
  rect: DOMRect | null
  onPick: (rows: number, cols: number) => void
  onClose: () => void
}

const sizeText = (rows: number, cols: number): string =>
  rows > 0
    ? `${rows} ${rows === 1 ? 'row' : 'rows'} × ${cols} ${cols === 1 ? 'column' : 'columns'}`
    : 'Choose a size'

/**
 * The "Table size" popover from design 05: a 5 × 5 grid that highlights from the top-left corner
 * to the hovered cell, with a live "4 rows × 3 columns" label. Mouse or arrow keys, Enter to insert,
 * Esc to close.
 */
export function TablePickerView({ rect, onPick, onClose }: Props): React.JSX.Element {
  const [size, setSize] = useState({ rows: 0, cols: 0 })
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    root.current?.focus()
    const onDown = (e: MouseEvent): void => {
      if (!root.current?.contains(e.target as Node)) onClose()
    }
    window.addEventListener('mousedown', onDown, true)
    return () => window.removeEventListener('mousedown', onDown, true)
  }, [onClose])

  const move = (dr: number, dc: number): void =>
    setSize((s) => ({
      rows: Math.min(MAX_TABLE_SIZE, Math.max(1, s.rows + dr)),
      cols: Math.min(MAX_TABLE_SIZE, Math.max(1, s.cols + dc))
    }))

  const left = Math.min(rect?.left ?? 0, window.innerWidth - 270)
  const below = window.innerHeight - (rect?.bottom ?? 0)
  const position =
    below < 320 && (rect?.top ?? 0) > below
      ? { left, bottom: window.innerHeight - (rect?.top ?? 0) + 6 }
      : { left, top: (rect?.bottom ?? 0) + 6 }

  return (
    <div
      ref={root}
      role="dialog"
      aria-label="Table size"
      tabIndex={-1}
      className="fixed z-50 w-[262px] rounded-xl border border-neutral-200 bg-white p-3.5 shadow-lg outline-none"
      style={position}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
        else if (e.key === 'Enter' && size.rows > 0) onPick(size.rows, size.cols)
        else if (e.key === 'ArrowDown') move(1, size.cols === 0 ? 1 : 0)
        else if (e.key === 'ArrowUp') move(-1, 0)
        else if (e.key === 'ArrowRight') move(size.rows === 0 ? 1 : 0, 1)
        else if (e.key === 'ArrowLeft') move(0, -1)
        else return
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <div className="mb-2 text-sm font-semibold">Table size</div>
      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${MAX_TABLE_SIZE}, 28px)` }}
        onMouseLeave={() => setSize({ rows: 0, cols: 0 })}
      >
        {Array.from({ length: MAX_TABLE_SIZE * MAX_TABLE_SIZE }, (_, i) => {
          const row = Math.floor(i / MAX_TABLE_SIZE) + 1
          const col = (i % MAX_TABLE_SIZE) + 1
          const on = row <= size.rows && col <= size.cols
          return (
            <button
              key={i}
              type="button"
              aria-label={`${row} rows by ${col} columns`}
              tabIndex={-1}
              onMouseEnter={() => setSize({ rows: row, cols: col })}
              onClick={() => onPick(row, col)}
              className={`h-7 w-7 rounded-md border ${
                on ? 'border-blue-300 bg-blue-100' : 'border-neutral-200 bg-white'
              }`}
            />
          )
        })}
      </div>
      <div className="mt-2.5 text-xs text-neutral-600" aria-live="polite">
        {sizeText(size.rows, size.cols)} · max {MAX_TABLE_SIZE} × {MAX_TABLE_SIZE}, evenly spaced
      </div>
    </div>
  )
}
