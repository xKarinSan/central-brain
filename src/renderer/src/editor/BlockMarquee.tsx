import type { Editor } from '@tiptap/core'
import { useEffect, useState } from 'react'
import { blockBoxes, blocksBetween, setBlockSelection, type BlockRange } from './BlockSelection'

/** The pointer has to travel this far before a press becomes a rectangle, so a click stays a click. */
const THRESHOLD = 4
const EDGE = 48
const MAX_SCROLL = 24

interface Box {
  left: number
  top: number
  width: number
  height: number
}

const same = (a: BlockRange | null, b: BlockRange | null): boolean =>
  a === b || (!!a && !!b && a.from === b.from && a.to === b.to)

/**
 * Drag a rectangle over the page to select whole blocks, as in Notion. It starts on empty space:
 * the margins beside the text, the gaps between blocks and the room below the last one, never on
 * text, the title or a button. The blocks the rectangle reaches are selected as it moves, and the
 * page scrolls when the pointer is held near its top or bottom edge. `root` is the note page.
 */
export function BlockMarquee({
  editor,
  root
}: {
  editor: Editor
  root: HTMLElement | null
}): React.JSX.Element | null {
  const [box, setBox] = useState<Box | null>(null)

  useEffect(() => {
    if (!root || !editor.isEditable) return
    const scroller = root.closest('main') ?? root.parentElement ?? document.documentElement

    const onDown = (down: PointerEvent): void => {
      const target = down.target as HTMLElement
      const pm = editor.view.dom
      const empty =
        target === root ||
        target === pm ||
        target === pm.parentElement ||
        target.tagName === 'ARTICLE'
      if (down.button !== 0 || !empty) return

      const startX = down.clientX
      const startY = down.clientY
      const startScroll = scroller.scrollTop
      let x = startX
      let y = startY
      let dragging = false
      let current: BlockRange | null = null
      let frame = 0

      const update = (): void => {
        // The press point moves up the screen as the page scrolls down
        const anchorY = startY - (scroller.scrollTop - startScroll)
        const left = Math.min(startX, x)
        const top = Math.min(anchorY, y)
        const width = Math.abs(x - startX)
        const height = Math.abs(y - anchorY)
        if (!dragging) {
          if (Math.hypot(x - startX, y - anchorY) < THRESHOLD) return
          dragging = true
          editor.view.focus()
        }
        setBox({ left, top, width, height })
        const next = blocksBetween(blockBoxes(editor.view), top, top + height)
        if (!same(next, current)) {
          current = next
          setBlockSelection(editor.view, next)
        }
      }

      const tick = (): void => {
        const rect = scroller.getBoundingClientRect()
        const speed =
          y < rect.top + EDGE
            ? -Math.min(MAX_SCROLL, (rect.top + EDGE - y) / 2)
            : y > rect.bottom - EDGE
              ? Math.min(MAX_SCROLL, (y - (rect.bottom - EDGE)) / 2)
              : 0
        if (speed !== 0 && dragging) {
          scroller.scrollTop += speed
          update()
        }
        frame = requestAnimationFrame(tick)
      }

      const onMove = (e: PointerEvent): void => {
        x = e.clientX
        y = e.clientY
        update()
      }
      const finish = (): void => {
        cancelAnimationFrame(frame)
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', finish)
        window.removeEventListener('pointercancel', finish)
        document.body.classList.remove('block-marquee-active')
        setBox(null)
      }

      down.preventDefault() // no text selection or focus change while dragging
      document.body.classList.add('block-marquee-active')
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', finish)
      window.addEventListener('pointercancel', finish)
      frame = requestAnimationFrame(tick)
    }

    root.addEventListener('pointerdown', onDown)
    return () => root.removeEventListener('pointerdown', onDown)
  }, [editor, root])

  if (!box) return null
  return <div className="block-marquee" style={box} aria-hidden="true" />
}
