import { ReactNodeViewRenderer } from '@tiptap/react'
import { DiagramBlock } from './DiagramBlock'
import { DiagramNode } from './DiagramNode'

/** The diagram block with its React view. It needs the note's id to put a new diagram in a project of the page's name. */
export const Diagram = DiagramNode.extend<{ noteId: string }>({
  addOptions() {
    return { ...this.parent?.(), noteId: '' }
  },
  addNodeView() {
    return ReactNodeViewRenderer(DiagramBlock)
  }
})
