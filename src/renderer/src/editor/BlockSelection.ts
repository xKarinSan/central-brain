import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, Selection, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'

/** A run of whole top-level blocks: `from` is before the first, `to` after the last. */
export interface BlockRange {
  from: number
  to: number
}

/** The top-level blocks with where they are on the screen, for choosing the ones a rectangle touches. */
export interface BlockBox extends BlockRange {
  top: number
  bottom: number
}

/**
 * The run of blocks a rectangle reaches, from its top and bottom edge. Only the vertical extent
 * counts, so a rectangle dragged down the margin beside the text selects the blocks it passes, as
 * in Notion. Null when it touches none.
 */
export function blocksBetween(blocks: BlockBox[], top: number, bottom: number): BlockRange | null {
  const hit = blocks.filter((b) => b.bottom >= top && b.top <= bottom)
  if (hit.length === 0) return null
  return { from: hit[0].from, to: hit[hit.length - 1].to }
}

export const blockSelectionKey = new PluginKey<BlockRange | null>('blockSelection')

/** The blocks currently selected as blocks (not as text), or null. */
export function getBlockSelection(state: EditorState): BlockRange | null {
  return blockSelectionKey.getState(state) ?? null
}

/**
 * Selects whole blocks, or none with null. The text cursor is put at the end of the last block, so
 * the editor keeps the keyboard; the blocks themselves are shown by decorations.
 */
export function setBlockSelection(view: EditorView, range: BlockRange | null): void {
  const tr = view.state.tr.setMeta(blockSelectionKey, { range })
  if (range) {
    const to = Math.min(range.to, tr.doc.content.size)
    tr.setSelection(Selection.near(tr.doc.resolve(to), -1))
  }
  view.dispatch(tr)
}

/** The top-level blocks of the document with their boxes on screen. */
export function blockBoxes(view: EditorView): BlockBox[] {
  const boxes: BlockBox[] = []
  view.state.doc.forEach((node, offset) => {
    const dom = view.nodeDOM(offset)
    if (!(dom instanceof HTMLElement)) return
    const rect = dom.getBoundingClientRect()
    boxes.push({ from: offset, to: offset + node.nodeSize, top: rect.top, bottom: rect.bottom })
  })
  return boxes
}

function deleteBlocks(view: EditorView, range: BlockRange): void {
  const tr = view.state.tr.setMeta(blockSelectionKey, { range: null })
  tr.delete(range.from, Math.min(range.to, tr.doc.content.size))
  tr.setSelection(Selection.near(tr.doc.resolve(Math.min(range.from, tr.doc.content.size))))
  view.dispatch(tr.scrollIntoView())
}

/**
 * Whole blocks selected as blocks, as when dragging a rectangle over them in Notion. They are
 * highlighted; Delete or Backspace removes them, Escape lets go, and copy and cut take them whole.
 * Anything that moves the cursor or changes the page lets go of them.
 */
export const BlockSelection = Extension.create({
  name: 'blockSelection',

  addProseMirrorPlugins() {
    return [
      new Plugin<BlockRange | null>({
        key: blockSelectionKey,
        state: {
          init: () => null,
          apply(tr, value) {
            const meta = tr.getMeta(blockSelectionKey) as { range: BlockRange | null } | undefined
            if (meta) return meta.range
            return tr.docChanged || tr.selectionSet ? null : value
          }
        },
        props: {
          decorations(state) {
            const range = getBlockSelection(state)
            if (!range) return null
            const marks: Decoration[] = []
            state.doc.forEach((node, offset) => {
              if (offset >= range.from && offset + node.nodeSize <= range.to)
                marks.push(
                  Decoration.node(offset, offset + node.nodeSize, { class: 'block-selected' })
                )
            })
            return DecorationSet.create(state.doc, marks)
          },
          handleKeyDown(view, event) {
            const range = getBlockSelection(view.state)
            if (!range) return false
            if (event.key === 'Backspace' || event.key === 'Delete') {
              deleteBlocks(view, range)
              return true
            }
            if (event.key === 'Escape' || event.key === 'Enter') {
              setBlockSelection(view, null)
              return true
            }
            // Typing would land in a cursor nobody can see: let go and swallow the key.
            if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
              setBlockSelection(view, null)
              return true
            }
            return false
          },
          handleDOMEvents: {
            copy: (view, event) => copyOrCut(view, event as ClipboardEvent, false),
            cut: (view, event) => copyOrCut(view, event as ClipboardEvent, true)
          }
        }
      })
    ]
  }
})

function copyOrCut(view: EditorView, event: ClipboardEvent, cut: boolean): boolean {
  const range = getBlockSelection(view.state)
  if (!range || !event.clipboardData) return false
  const slice = view.state.doc.slice(range.from, range.to)
  const { dom, text } = view.serializeForClipboard(slice)
  event.clipboardData.setData('text/html', dom.innerHTML)
  event.clipboardData.setData('text/plain', text)
  event.preventDefault()
  if (cut) deleteBlocks(view, range)
  return true
}
