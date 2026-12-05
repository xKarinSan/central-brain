import type { Editor } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { DragHandle } from '@tiptap/extension-drag-handle'
import { BLOCK_MENU_EVENT, type BlockMenuDetail } from './BlockMenu'

const TABLE_PARTS = ['tableRow', 'tableCell', 'tableHeader']
const LIST_CONTAINERS = ['bulletList', 'orderedList']
// The title and the content wrapper are parts of a toggle, like table rows: the toggle is the target.
const TOGGLE_PARTS = ['detailsSummary', 'detailsContent']
// An indent is only a holder of children; the blocks inside it get the grips.
const INDENT = 'blockIndent'

const GRIP_SVG = `<svg width="14" height="16" viewBox="0 0 14 16" fill="currentColor" aria-hidden="true">
  <circle cx="4" cy="3" r="1.4" /><circle cx="10" cy="3" r="1.4" />
  <circle cx="4" cy="8" r="1.4" /><circle cx="10" cy="8" r="1.4" />
  <circle cx="4" cy="13" r="1.4" /><circle cx="10" cy="13" r="1.4" />
</svg>`

/**
 * Which nodes the grip may attach to. Rows, cells and the paragraph inside a cell are not
 * targets (the table as a whole is), and neither is a list as a whole: each list item gets its
 * own grip, at its own nesting level, so items can be reordered one by one.
 */
export function dragTargets({ node, parent }: { node: Node; parent: Node | null }): number {
  const excluded =
    TABLE_PARTS.includes(node.type.name) ||
    TABLE_PARTS.includes(parent?.type.name ?? '') ||
    LIST_CONTAINERS.includes(node.type.name) ||
    TOGGLE_PARTS.includes(node.type.name) ||
    node.type.name === INDENT
  return excluded ? 1000 : 0
}

/**
 * The rectangle of a block's first row: its top (below the block's own padding) and one line
 * high. The grip is centred on this, so it sits level with the first line of text, and on the top
 * row of a tall block such as an image or a code block, instead of hanging from the block's edge.
 */
function firstRow(editor: Editor, pos: number): { getBoundingClientRect: () => DOMRect } | null {
  const dom = pos >= 0 ? editor.view.nodeDOM(pos) : null
  if (!(dom instanceof HTMLElement)) return null
  return {
    getBoundingClientRect: () => {
      const rect = dom.getBoundingClientRect()
      // A list item's box starts after its bullet, which sits in the list's padding. Move the
      // reference left by that padding, so the grip is left of the bullet at this item's own level.
      const bullet =
        dom.tagName === 'LI' && dom.parentElement
          ? parseFloat(getComputedStyle(dom.parentElement).paddingLeft) || 0
          : 0
      const style = getComputedStyle(dom)
      const padTop = parseFloat(style.paddingTop) || 0
      const line = parseFloat(style.lineHeight)
      const row = Number.isFinite(line) ? line : 28
      return new DOMRect(
        rect.left - bullet,
        rect.top + padTop,
        rect.width,
        Math.max(1, Math.min(row, rect.height - padTop))
      )
    }
  }
}

/**
 * The grip that appears beside the block under the pointer, as in Notion. Drag it to move the
 * block (a line shows where it will land, see blockDrop.ts); click it to open the block menu
 * (BlockMenu.tsx): Turn into, Duplicate, Delete. A click also selects the block.
 *
 * This is the plain TipTap extension, added with the other extensions when the editor is created.
 * The React wrapper registers its plugin afterwards, which reconfigures the editor and stops the
 * slash menu from opening.
 */
export function blockHandle(): ReturnType<typeof DragHandle.configure> {
  let editor: Editor | null = null
  let target = -1 // the block the grip is currently next to
  let wrapper: HTMLElement | null = null
  let watching: Editor | null = null

  // After a drag the plugin hides the grip but still remembers the block, and only shows it again
  // when the pointer reaches a different block, so hovering the block you just moved would show
  // nothing. While the grip is hidden and the pointer is over the block it belongs to, show it.
  // (Typing and leaving the editor forget the block, so this does nothing then.)
  const watch = (current: Editor): void => {
    if (watching === current) return
    watching = current
    current.view.dom.addEventListener('mousemove', (event) => {
      if (!wrapper || wrapper.style.visibility !== 'hidden' || target < 0) return
      const block = current.view.nodeDOM(target)
      if (!(block instanceof HTMLElement)) return
      const rect = block.getBoundingClientRect()
      if (event.clientY < rect.top || event.clientY > rect.bottom) return
      wrapper.style.visibility = ''
      wrapper.style.pointerEvents = 'auto'
    })
  }

  return DragHandle.configure({
    render: () => {
      wrapper = document.createElement('div')
      wrapper.className = 'drag-handle'
      // The plugin only hides the grip after the first hover. Until a block is hovered it would sit
      // at the page's top-left corner, so start hidden; the plugin shows it beside the hovered block.
      wrapper.style.visibility = 'hidden'
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'block-handle'
      button.setAttribute('aria-label', 'Drag to move, click for menu')
      button.title = 'Drag to move · click for menu'
      button.innerHTML = GRIP_SVG
      button.addEventListener('click', () => {
        if (!editor || target < 0) return
        editor.chain().focus().setNodeSelection(target).run()
        const rect = button.getBoundingClientRect()
        const detail: BlockMenuDetail = { pos: target, left: rect.right + 8, top: rect.top }
        window.dispatchEvent(new CustomEvent(BLOCK_MENU_EVENT, { detail }))
      })
      wrapper.appendChild(button)
      return wrapper
    },
    computePositionConfig: { placement: 'left', strategy: 'absolute' },
    nested: { edgeDetection: 'none', rules: [{ id: 'dragTargets', evaluate: dragTargets }] },
    // The plugin also passes the block's position, which the option's type leaves out.
    onNodeChange: (data) => {
      const { editor: current, pos } = data as unknown as { editor: Editor; pos: number }
      editor = current
      target = pos
      watch(current)
    },
    getReferencedVirtualElement: () => (editor ? firstRow(editor, target) : null)
  })
}
