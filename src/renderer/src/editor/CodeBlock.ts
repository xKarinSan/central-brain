import { ReactNodeViewRenderer } from '@tiptap/react'
import { CodeBlockNode } from './CodeBlockNode'
import { CodeBlockView } from './CodeBlockView'

/** The code block with its React view. Tab indents inside the block instead of leaving the editor. */
export const CodeBlock = CodeBlockNode.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView)
  },
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Tab: ({ editor }) => {
        if (!editor.isActive('codeBlock')) return false
        // Raw text: insertContent would trim a whitespace-only string away.
        editor.view.dispatch(editor.state.tr.insertText('  '))
        return true
      }
    }
  }
})
