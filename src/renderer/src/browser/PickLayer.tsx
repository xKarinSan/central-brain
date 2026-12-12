import { useCallback, useEffect, useRef, useState } from 'react'
import type { BrowserPickOp, PickBox, PickResult } from '@shared/api'
import { CaptureMenu } from './CaptureMenu'

const DRAG_START = 4
const HOVER_EVERY_MS = 40

const pct = (n: number): string => `${n * 100}%`

function Outline({ box, className }: { box: PickBox; className: string }): React.JSX.Element {
  return (
    <div
      className={`pointer-events-none absolute ${className}`}
      style={{ left: pct(box.fx), top: pct(box.fy), width: pct(box.fw), height: pct(box.fh) }}
    />
  )
}

/**
 * The layer over a browser tab's page while Select is on, working like the browser's inspect
 * element picker: hover outlines the element under the pointer, a click selects it, Shift-click adds,
 * the arrow keys widen it to its parent or narrow it to a child, a drag selects what the rectangle
 * covers. The page cannot be asked about its elements from here, so every step goes to the page
 * through `browser.pick` and the answer comes back as boxes (fractions of the visible area).
 */
export function PickLayer({
  guestId,
  busy,
  onCopy,
  onWrite,
  onExit
}: {
  guestId: number
  busy: boolean
  onCopy: () => void
  onWrite: () => void
  onExit: () => void
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const [boxes, setBoxes] = useState<PickBox[]>([])
  const [count, setCount] = useState(0)
  const [hover, setHover] = useState<{ box: PickBox; label: string } | null>(null)
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const press = useRef<{ x: number; y: number; shift: boolean } | null>(null)
  const hoverSeq = useRef(0)
  const lastHover = useRef(0)

  const place = (e: {
    clientX: number
    clientY: number
  }): { x: number; y: number; w: number; h: number } => {
    const r = ref.current?.getBoundingClientRect()
    return {
      x: e.clientX - (r?.left ?? 0),
      y: e.clientY - (r?.top ?? 0),
      w: Math.max(1, r?.width ?? 1),
      h: Math.max(1, r?.height ?? 1)
    }
  }

  const step = useCallback(
    async (op: BrowserPickOp): Promise<PickResult | null> => {
      try {
        const result = await window.api.browser.pick(guestId, op)
        if (op.op !== 'hover') {
          setBoxes(result.boxes)
          setCount(result.count)
        }
        return result
      } catch {
        return null
      }
    },
    [guestId]
  )

  // Leaving Select (or the tab closing) must not leave the page's selection behind.
  useEffect(() => {
    ref.current?.focus()
    return () => {
      void window.api.browser.pick(guestId, { op: 'clear' }).catch(() => {})
    }
  }, [guestId])

  const onMouseMove = (e: React.MouseEvent): void => {
    if (menu) return
    const p = place(e)
    if (press.current) {
      const dx = p.x - press.current.x
      const dy = p.y - press.current.y
      if (drag || Math.hypot(dx, dy) > DRAG_START) {
        setHover(null)
        setDrag({ x0: press.current.x, y0: press.current.y, x1: p.x, y1: p.y })
      }
      return
    }
    const now = performance.now()
    if (now - lastHover.current < HOVER_EVERY_MS) return
    lastHover.current = now
    const mine = ++hoverSeq.current
    void step({ op: 'hover', fx: p.x / p.w, fy: p.y / p.h }).then((result) => {
      if (mine !== hoverSeq.current || !result) return
      setHover(result.boxes[0] ? { box: result.boxes[0], label: result.label } : null)
    })
  }

  const onMouseDown = (e: React.MouseEvent): void => {
    ref.current?.focus()
    if (e.button !== 0) return
    const p = place(e)
    press.current = { x: p.x, y: p.y, shift: e.shiftKey }
  }

  const onMouseUp = (e: React.MouseEvent): void => {
    const start = press.current
    press.current = null
    if (e.button !== 0 || !start) return
    const p = place(e)
    hoverSeq.current++
    if (drag) {
      setDrag(null)
      void step({
        op: 'rect',
        fx0: start.x / p.w,
        fy0: start.y / p.h,
        fx1: p.x / p.w,
        fy1: p.y / p.h
      })
    } else {
      void step({ op: 'point', fx: p.x / p.w, fy: p.y / p.h, add: start.shift })
    }
  }

  const onContextMenu = (e: React.MouseEvent): void => {
    e.preventDefault()
    const p = place(e)
    void (async () => {
      // A right-click on something not selected selects it first, as inspect element does.
      if (count === 0) await step({ op: 'point', fx: p.x / p.w, fy: p.y / p.h, add: false })
      setMenu({ x: p.x, y: p.y })
    })()
  }

  const onWheel = (e: React.WheelEvent): void => {
    setHover(null)
    void step({ op: 'scroll', dx: e.deltaX, dy: e.deltaY })
  }

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      if (menu) setMenu(null)
      else if (count > 0) void step({ op: 'clear' })
      else onExit()
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      void step({ op: 'relation', to: e.key === 'ArrowUp' ? 'parent' : 'child' })
    }
  }

  const dragBox = drag
    ? {
        left: Math.min(drag.x0, drag.x1),
        top: Math.min(drag.y0, drag.y1),
        width: Math.abs(drag.x1 - drag.x0),
        height: Math.abs(drag.y1 - drag.y0)
      }
    : null

  return (
    <div
      ref={ref}
      tabIndex={0}
      role="application"
      aria-label="Pick elements on the page. Click to select, Shift-click to add, arrow keys to widen or narrow, drag for a rectangle, right-click for actions, Escape to leave."
      onMouseMove={onMouseMove}
      onMouseDown={onMouseDown}
      onMouseUp={onMouseUp}
      onMouseLeave={() => setHover(null)}
      onContextMenu={onContextMenu}
      onWheel={onWheel}
      onKeyDown={onKeyDown}
      className="absolute inset-0 z-10 cursor-crosshair overflow-hidden outline-none"
    >
      {boxes.map((box, i) => (
        <Outline key={i} box={box} className="border-2 border-indigo-500 bg-indigo-500/15" />
      ))}
      {hover && (
        <>
          <Outline box={hover.box} className="border border-dashed border-sky-500 bg-sky-400/15" />
          <div
            className="pointer-events-none absolute rounded bg-sky-600 px-1.5 py-0.5 text-[11px] text-white"
            style={{
              left: pct(Math.max(0, Math.min(hover.box.fx, 0.9))),
              top: `calc(${pct(Math.max(0, hover.box.fy))} - 1.4rem)`
            }}
          >
            {hover.label}
          </div>
        </>
      )}
      {dragBox && (
        <div
          className="pointer-events-none absolute border border-indigo-500 bg-indigo-500/10"
          style={dragBox}
        />
      )}
      <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-neutral-900/80 px-2 py-1 text-xs text-white">
        {count > 0
          ? `${count} selected · right-click to copy · ↑ ↓ widen or narrow · Esc clears`
          : 'Click an element, Shift-click to add, or drag a rectangle · Esc leaves'}
      </div>
      {menu && (
        <CaptureMenu
          x={menu.x}
          y={menu.y}
          heading={`${count} selected`}
          busy={busy || count === 0}
          onCopy={onCopy}
          onWrite={onWrite}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  )
}
