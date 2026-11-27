import { NodeSelection } from '@tiptap/pm/state'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { useVaultStore } from '../store/vaultStore'
import { ChildPageRow } from './ChildPageRow'
import { ChildPageNode } from './ChildPageNode'

/** Trashes the child behind a selected row. The row stays in the document, hidden, for restore. */
function trashSelectedChild(editor: import('@tiptap/core').Editor): boolean {
  const { selection } = editor.state
  if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'childPage')
    return false
  const id = selection.node.attrs.id as string
  void window.api.vault
    .trash(id)
    .then(() => useVaultStore.getState().refresh())
    .catch(() => {})
  return true
}

export const ChildPage = ChildPageNode.extend<{ parentId: string }>({
  addOptions() {
    return { parentId: '' }
  },
  addNodeView() {
    return ReactNodeViewRenderer(ChildPageRow)
  },
  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => trashSelectedChild(editor),
      Delete: ({ editor }) => trashSelectedChild(editor)
    }
  }
})
