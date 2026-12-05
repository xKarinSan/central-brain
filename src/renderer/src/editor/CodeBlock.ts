import type { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { duplicateBlock } from './blockTypes'
import {
  commentMarker,
  indent,
  lineHasContent,
  lineIndent,
  outdent,
  toggleComment,
  type TextEdit
} from './codeBlockEdit'
import { CodeBlockNode } from './CodeBlockNode'
import { CodeBlockView } from './CodeBlockView'

interface Where {
  /** Document position of the first character inside the block. */
  start: number
  text: string
  /** The selection as offsets in the block's text. */
  from: number
  to: number
  language: string | null
}

/** The code block holding the whole selection, or null when the selection is somewhere else. */
function where(editor: Editor): Where | null {
  const { $from, $to } = editor.state.selection
  if ($from.parent.type.name !== 'codeBlock' || $from.parent !== $to.parent) return null
  const start = $from.start()
  return {
    start,
    text: $from.parent.textContent,
    from: $from.pos - start,
    to: $to.pos - start,
    language: ($from.parent.attrs.language as string | null) ?? null
  }
}

/** Applies a text edit inside the block and moves the selection to where the edit says. */
function apply(editor: Editor, w: Where, edit: TextEdit): void {
  // Raw text: insertContent would trim a whitespace-only string away.
  const tr = editor.state.tr.insertText(edit.insert, w.start + edit.from, w.start + edit.to)
  tr.setSelection(TextSelection.create(tr.doc, w.start + edit.selFrom, w.start + edit.selTo))
  editor.view.dispatch(tr)
}

/** The commands of a code block, as in Notion. Keys that TipTap's code block already has (Mod+Alt+C, Backspace at the start, Mod+Enter, Enter three times and ArrowDown at the end to leave) are kept. */
export const CodeBlock = CodeBlockNode.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView)
  },
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Tab: ({ editor }) => {
        const w = where(editor)
        if (!w) return false
        apply(editor, w, indent(w.text, w.from, w.to))
        return true
      },
      'Shift-Tab': ({ editor }) => {
        const w = where(editor)
        if (!w) return false
        const edit = outdent(w.text, w.from, w.to)
        if (edit) apply(editor, w, edit)
        return true // inside a block Shift+Tab never moves the focus away
      },
      Enter: ({ editor }) => {
        const w = where(editor)
        if (!w || w.from !== w.to) return false
        const before = w.text.slice(0, w.from)
        // Leave the third Enter at the end of the block to TipTap, which uses it to exit the block.
        if (w.from === w.text.length && before.endsWith('\n\n')) return false
        const pad = lineHasContent(w.text, w.from) ? lineIndent(w.text, w.from) : ''
        if (!pad) return false
        editor.view.dispatch(editor.state.tr.insertText(`\n${pad}`))
        return true
      },
      'Mod-a': ({ editor }) => {
        const w = where(editor)
        if (!w) return false
        // The first press selects the block's text; once it is all selected, the page.
        if (w.from === 0 && w.to === w.text.length) return false
        const { tr } = editor.state
        tr.setSelection(TextSelection.create(tr.doc, w.start, w.start + w.text.length))
        editor.view.dispatch(tr)
        return true
      },
      'Mod-/': ({ editor }) => {
        const w = where(editor)
        if (!w) return false
        const marker = commentMarker(w.language)
        if (!marker) return true // no line comment in this language: do nothing, but keep the key
        const edit = toggleComment(w.text, w.from, w.to, marker)
        if (edit) apply(editor, w, edit)
        return true
      },
      'Mod-d': ({ editor }) => {
        if (!editor.isActive('codeBlock')) return false
        const { $from } = editor.state.selection
        duplicateBlock(editor, $from.before())
        return true
      }
    }
  }
})
