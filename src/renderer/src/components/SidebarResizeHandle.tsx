import { useRef } from 'react'
import {
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  clampSidebarWidth,
  useLayoutStore
} from '../store/layoutStore'

const KEY_STEP = 16

/**
 * The strip on the sidebar's right edge. Drag it to make the sidebar wider or narrower (200 to 520
 * px, never over half the window), double-click to go back to the default, or focus it and use the
 * arrow keys. The width is saved when the drag ends, not on every move.
 */
export function SidebarResizeHandle(): React.JSX.Element {
  const width = useLayoutStore((s) => s.sidebarWidth)
  const setWidth = useLayoutStore((s) => s.setSidebarWidth)
  const commit = useLayoutStore((s) => s.commitSidebarWidth)
  const reset = useLayoutStore((s) => s.resetSidebarWidth)
  const drag = useRef<{ startX: number; startWidth: number } | null>(null)

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      aria-valuemin={SIDEBAR_MIN_WIDTH}
      aria-valuemax={SIDEBAR_MAX_WIDTH}
      aria-valuenow={width}
      tabIndex={0}
      title="Drag to resize, double-click to reset"
      className="group absolute inset-y-0 -right-1 z-20 w-2 cursor-col-resize touch-none select-none focus:outline-none"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { startX: e.clientX, startWidth: width }
        document.body.style.cursor = 'col-resize'
        document.body.style.userSelect = 'none'
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        setWidth(clampSidebarWidth(d.startWidth + e.clientX - d.startX, window.innerWidth))
      }}
      onPointerUp={() => {
        if (!drag.current) return
        drag.current = null
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
        commit()
      }}
      onPointerCancel={() => {
        drag.current = null
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
        commit()
      }}
      onDoubleClick={reset}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        setWidth(
          clampSidebarWidth(
            width + (e.key === 'ArrowRight' ? KEY_STEP : -KEY_STEP),
            window.innerWidth
          )
        )
        commit()
      }}
    >
      <div className="mx-auto h-full w-0.5 bg-transparent transition-colors group-hover:bg-blue-400/60 group-focus-visible:bg-blue-400/60 group-active:bg-blue-500" />
    </div>
  )
}
