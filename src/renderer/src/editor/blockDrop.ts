import { Extension } from '@tiptap/core'
import type { Slice } from '@tiptap/pm/model'
import {
  NodeSelection,
  Plugin,
  PluginKey,
  type EditorState,
  type Selection,
  type Transaction
} from '@tiptap/pm/state'
import { dropPoint } from '@tiptap/pm/transform'
import type { EditorView } from '@tiptap/pm/view'

/** True when the dragged content is made of list items, which may be dropped inside a list. */
export function isListItemSlice(slice: Slice): boolean {
  let all = slice.content.childCount > 0
  slice.content.forEach((node) => {
    if (node.type.name !== 'listItem') all = false
  })
  return all
}

/**
 * Where a block dropped at the pointer should go: between two top-level blocks, never inside a
 * list item, table cell or any other container. It lands before the block under the pointer when
 * the pointer is in its upper half and after it in its lower half. Null when there is no block.
 */
export function topLevelDropPos(view: EditorView, x: number, y: number): number | null {
  const hit = view.posAtCoords({ left: x, top: y })
  if (!hit) return null
  const doc = view.state.doc
  // The top-level block under the pointer. `inside` names the node the pointer is over, which is
  // the only reliable answer over a block with no text in it (an image, a card, a page row): for
  // those `pos` is just a boundary next to it and says nothing about which half was hit.
  let start: number
  if (hit.inside >= 0) {
    const $inside = doc.resolve(hit.inside)
    start = $inside.depth === 0 ? hit.inside : $inside.before(1)
  } else {
    const $pos = doc.resolve(hit.pos)
    if ($pos.depth === 0) return hit.pos // in the gap between two top-level blocks
    start = $pos.before(1)
  }
  const block = doc.nodeAt(start)
  const dom = view.nodeDOM(start)
  if (!block || !(dom instanceof HTMLElement)) return null
  const rect = dom.getBoundingClientRect()
  return y < rect.top + rect.height / 2 ? start : start + block.nodeSize
}

/** Where the dragged content goes: top-level for blocks, ProseMirror's own choice for list items. */
function dropTarget(view: EditorView, slice: Slice | null, x: number, y: number): number | null {
  if (slice && isListItemSlice(slice)) {
    const hit = view.posAtCoords({ left: x, top: y })
    if (!hit) return null
    return dropPoint(view.state.doc, hit.pos, slice) ?? hit.pos
  }
  return topLevelDropPos(view, x, y)
}

/**
 * Moves dragged blocks to `pos`: removes them from where they were and inserts them at the mapped
 * position, leaving them selected. `source` is the selection the drag started with, which the
 * drag handle records in `view.dragging.node`. The current selection is not used when that is
 * known, because the table plugin turns a selected table into a cell selection, and deleting
 * that only empties the cells.
 */
export function moveBlocks(
  state: EditorState,
  slice: Slice,
  pos: number,
  source: Selection = state.selection
): Transaction {
  const tr = state.tr
  source.replace(tr)
  const at = tr.mapping.map(pos)
  tr.insert(at, slice.content)
  if (slice.content.childCount === 1 && !slice.content.firstChild?.isText) {
    tr.setSelection(NodeSelection.create(tr.doc, at))
  }
  return tr.scrollIntoView().setMeta('uiEvent', 'drop')
}

/** The line shown where a dragged block will land. */
function lineAt(
  view: EditorView,
  pos: number
): { top: number; left: number; width: number } | null {
  const $pos = view.state.doc.resolve(pos)
  const before = $pos.nodeBefore
  const after = $pos.nodeAfter
  const dom = before
    ? view.nodeDOM(pos - before.nodeSize)
    : after
      ? view.nodeDOM(pos)
      : view.nodeDOM($pos.before())
  if (!(dom instanceof HTMLElement)) return null
  const rect = dom.getBoundingClientRect()
  return { top: before ? rect.bottom : rect.top, left: rect.left, width: rect.width }
}

const key = new PluginKey('blockDrop')

/**
 * Dropping a dragged block. ProseMirror puts a block dropped next to a list inside the first list
 * item; this puts it between top-level blocks instead, and draws the blue drop line itself so the
 * line always shows where the block will really land. Dragged list items keep the default
 * behaviour, so they can still be reordered inside their list.
 */
export const BlockDrop = Extension.create({
  name: 'blockDrop',

  addProseMirrorPlugins() {
    let line: HTMLDivElement | null = null
    const hideLine = (): void => {
      line?.remove()
      line = null
    }
    const showLine = (view: EditorView, pos: number): void => {
      const at = lineAt(view, pos)
      if (!at) return hideLine()
      if (!line) {
        line = document.createElement('div')
        line.className = 'block-drop-line'
        document.body.appendChild(line)
      }
      line.style.top = `${at.top - 1}px`
      line.style.left = `${at.left}px`
      line.style.width = `${at.width}px`
    }

    return [
      new Plugin({
        key,
        view: () => ({ destroy: hideLine }),
        props: {
          handleDOMEvents: {
            dragover(view, event) {
              const slice = view.dragging?.slice ?? null
              const pos = dropTarget(view, slice, event.clientX, event.clientY)
              if (pos === null) hideLine()
              else showLine(view, pos)
              return false
            },
            dragleave(view, event) {
              if (!view.dom.contains(event.relatedTarget as Node | null)) hideLine()
              return false
            },
            dragend() {
              hideLine()
              return false
            },
            drop() {
              hideLine()
              return false
            }
          },
          handleDrop(view, event, slice, moved) {
            if (!moved || isListItemSlice(slice)) return false
            const pos = topLevelDropPos(view, event.clientX, event.clientY)
            if (pos === null) return false
            event.preventDefault()
            // the drag handle records the node it started dragging; that is what to remove
            const dragged = (view.dragging as { node?: NodeSelection } | null)?.node
            view.dispatch(moveBlocks(view.state, slice, pos, dragged))
            view.focus()
            return true
          }
        }
      })
    ]
  }
})
