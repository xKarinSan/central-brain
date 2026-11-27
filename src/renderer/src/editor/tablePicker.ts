import type { Editor } from '@tiptap/core'
import { ReactRenderer } from '@tiptap/react'
import { TablePickerView } from './TablePickerView'

/**
 * Opens the table size picker at the cursor. Choosing a size inserts a table with a header row;
 * Esc or a click elsewhere closes it without inserting.
 */
export function openTablePicker(editor: Editor): void {
  const { from } = editor.state.selection
  const coords = editor.view.coordsAtPos(from)
  const rect = new DOMRect(coords.left, coords.top, 0, coords.bottom - coords.top)

  let picker: ReactRenderer | null = null
  const close = (): void => {
    picker?.element.remove()
    picker?.destroy()
    picker = null
    editor.commands.focus()
  }
  picker = new ReactRenderer(TablePickerView, {
    editor,
    props: {
      rect,
      onClose: close,
      onPick: (rows: number, cols: number) => {
        close()
        editor.chain().focus().insertTable({ rows, cols, withHeaderRow: true }).run()
      }
    }
  })
  document.body.appendChild(picker.element)
}
