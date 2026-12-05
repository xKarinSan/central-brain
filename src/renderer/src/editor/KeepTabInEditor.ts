import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'

/**
 * Tab and Shift+Tab never leave the editor, as in Notion. Lists, tables and code blocks handle
 * the keys first (this has a lower priority). When none of them does, for example Tab on the first
 * item of a list, which has nothing above it to nest under, the browser would move the focus to
 * the next control and scroll the page there. This stops that and leaves the text as it is.
 */
export const KeepTabInEditor = Extension.create({
  name: 'keepTabInEditor',
  priority: 1,
  addKeyboardShortcuts() {
    return {
      Tab: () => true,
      'Shift-Tab': () => true
    }
  }
})

/** The scroll position of every scrolled ancestor of `node`, and of the page itself. */
export function holdScroll(node: HTMLElement): () => void {
  const held: { el: Element; top: number; left: number }[] = []
  for (let el: HTMLElement | null = node; el; el = el.parentElement) {
    if (el.scrollTop || el.scrollLeft) held.push({ el, top: el.scrollTop, left: el.scrollLeft })
  }
  const root = node.ownerDocument.scrollingElement
  if (root && !held.some((h) => h.el === root) && (root.scrollTop || root.scrollLeft)) {
    held.push({ el: root, top: root.scrollTop, left: root.scrollLeft })
  }
  return () => {
    for (const h of held) {
      h.el.scrollTop = h.top
      h.el.scrollLeft = h.left
    }
  }
}

/**
 * Nesting or un-nesting an item must not move the page. The change rebuilds part of the document
 * and the page can jump (to the top) while it does, so the scroll position is put back once the
 * editor has redrawn. Runs before the keys are handled, and leaves them to do their work.
 */
export const KeepScrollOnTab = Extension.create({
  name: 'keepScrollOnTab',
  priority: 1000,
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleKeyDown: (view, event) => {
            if (event.key !== 'Tab') return false
            const restore = holdScroll(view.dom as HTMLElement)
            // Twice: once after the redraw, and once more after the layout that follows it.
            requestAnimationFrame(() => {
              restore()
              requestAnimationFrame(restore)
            })
            return false
          }
        }
      })
    ]
  }
})
