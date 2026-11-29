import type { Editor } from '@tiptap/core'
import { useEffect, useRef, useState } from 'react'
import { EDIT_LINK_EVENT } from './BubbleToolbar'

interface Hovered {
  href: string
  /** A position inside the link's text. */
  pos: number
  left: number
  top: number
}

const SHOW_DELAY_MS = 250
const HIDE_DELAY_MS = 200

/**
 * A small popover under a link in the text, shown on hover: Open, Edit and Remove. Preview cards
 * and child page rows are not links in this sense and get nothing.
 */
export function LinkPopover({ editor }: { editor: Editor }): React.JSX.Element | null {
  const [hovered, setHovered] = useState<Hovered | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    const dom = editor.view.dom
    const later = (fn: () => void, ms: number): void => {
      clearTimeout(timer.current)
      timer.current = setTimeout(fn, ms)
    }
    const linkAt = (target: EventTarget | null): HTMLAnchorElement | null => {
      const a = (target as HTMLElement | null)?.closest?.('a') ?? null
      if (!a || !dom.contains(a) || a.closest('[data-link-preview]')) return null
      return /^(https?:|mailto:)/i.test(a.getAttribute('href') ?? '') ? a : null
    }
    const onOver = (e: MouseEvent): void => {
      const a = linkAt(e.target)
      if (!a || !editor.isEditable) return
      later(() => {
        const rect = a.getBoundingClientRect()
        setHovered({
          href: a.getAttribute('href') ?? '',
          pos: editor.view.posAtDOM(a, 0) + 1,
          left: rect.left,
          top: rect.bottom + 6
        })
      }, SHOW_DELAY_MS)
    }
    const onOut = (e: MouseEvent): void => {
      if (linkAt(e.target)) later(() => setHovered(null), HIDE_DELAY_MS)
    }
    const hide = (): void => {
      clearTimeout(timer.current)
      setHovered(null)
    }
    dom.addEventListener('mouseover', onOver)
    dom.addEventListener('mouseout', onOut)
    dom.addEventListener('keydown', hide)
    window.addEventListener('scroll', hide, true)
    return () => {
      clearTimeout(timer.current)
      dom.removeEventListener('mouseover', onOver)
      dom.removeEventListener('mouseout', onOut)
      dom.removeEventListener('keydown', hide)
      window.removeEventListener('scroll', hide, true)
    }
  }, [editor])

  if (!hovered) return null

  const selectLink = (): ReturnType<Editor['chain']> =>
    editor.chain().focus().setTextSelection(hovered.pos).extendMarkRange('link')
  const btn = 'rounded-md px-2 py-1 text-xs font-medium hover:bg-neutral-100'

  return (
    <div
      onMouseEnter={() => clearTimeout(timer.current)}
      onMouseLeave={() => {
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setHovered(null), HIDE_DELAY_MS)
      }}
      style={{ left: hovered.left, top: hovered.top }}
      className="fixed z-30 flex max-w-[360px] items-center gap-1 rounded-lg border border-neutral-200 bg-white p-1 shadow-lg"
    >
      <span className="max-w-[200px] truncate px-2 text-xs text-neutral-500">{hovered.href}</span>
      <button
        className={`${btn} text-neutral-700`}
        onClick={() => {
          window.open(hovered.href, '_blank', 'noopener')
          setHovered(null)
        }}
      >
        Open
      </button>
      <button
        className={`${btn} text-neutral-700`}
        onClick={() => {
          selectLink().run()
          window.dispatchEvent(new Event(EDIT_LINK_EVENT))
          setHovered(null)
        }}
      >
        Edit
      </button>
      <button
        className={`${btn} text-red-600 hover:bg-red-50`}
        onClick={() => {
          selectLink().unsetLink().run()
          setHovered(null)
        }}
      >
        Remove
      </button>
    </div>
  )
}
