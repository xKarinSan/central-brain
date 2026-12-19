import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const MIN_SCALE = 0.1
const MAX_SCALE = 10

/**
 * Dark full-window viewer for images and Mermaid diagrams: drag to pan, scroll to zoom (toward the
 * cursor), zoom shown as a percentage, Esc or the X button to close. The content is shown fitted at
 * 100%, so the percentage is relative to the fitted size.
 */
export function FullscreenViewer({
  title,
  onClose,
  actions,
  children
}: {
  /** What is being shown, for the caption, e.g. "Mermaid diagram". */
  title: string
  onClose: () => void
  /** Extra buttons, shown left of the zoom percentage. */
  actions?: React.ReactNode
  children: React.ReactNode
}): React.JSX.Element {
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null)
  const stage = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  // React registers wheel listeners as passive, so preventDefault needs a native listener.
  useEffect(() => {
    const el = stage.current
    if (!el) return
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const cx = e.clientX - rect.left - rect.width / 2
      const cy = e.clientY - rect.top - rect.height / 2
      setView((v) => {
        const scale = Math.min(
          MAX_SCALE,
          Math.max(MIN_SCALE, v.scale * Math.exp(-e.deltaY * 0.0015))
        )
        const k = scale / v.scale
        return { scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k }
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  return createPortal(
    <div
      ref={stage}
      role="dialog"
      aria-modal="true"
      aria-label="Fullscreen viewer"
      className="fixed inset-0 z-[100] select-none overflow-hidden bg-(--color-viewer)"
      style={{ cursor: dragging ? 'grabbing' : 'grab' }}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y }
        setDragging(true)
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        setView((v) => ({ ...v, x: d.x + e.clientX - d.px, y: d.y + e.clientY - d.py }))
      }}
      onPointerUp={() => {
        drag.current = null
        setDragging(false)
      }}
      onDoubleClick={() => setView({ scale: 1, x: 0, y: 0 })}
    >
      <div
        className="pointer-events-none absolute left-1/2 top-1/2"
        style={{
          transform: `translate(-50%, -50%) translate(${view.x}px, ${view.y}px) scale(${view.scale})`
        }}
      >
        {children}
      </div>
      <div className="pointer-events-none absolute left-5 top-5 text-sm text-(--color-viewer-ink)">
        {title} · drag to pan, scroll to zoom
      </div>
      <div className="pointer-events-none absolute bottom-5 left-0 right-0 text-center text-xs text-neutral-400">
        Esc to close
      </div>
      <div className="absolute right-4 top-4 flex items-center gap-3">
        {actions}
        <span
          className="rounded-md bg-(--color-viewer-chip) px-2 py-1 text-sm text-(--color-viewer-ink)"
          aria-live="polite"
        >
          {Math.round(view.scale * 100)}%
        </span>
        <button
          aria-label="Close"
          title="Close (Esc)"
          onClick={onClose}
          className="flex h-8 w-8 items-center justify-center rounded-md bg-(--color-viewer-chip) text-lg text-(--color-viewer-ink) hover:bg-(--color-viewer-chip-hover)"
        >
          ✕
        </button>
      </div>
    </div>,
    document.body
  )
}
