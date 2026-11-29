import { ReactNodeViewRenderer } from '@tiptap/react'
import { TableOfContentsNode } from './TableOfContentsNode'
import { TableOfContentsView } from './TableOfContentsView'

/** The table of contents block with its React list. */
export const TableOfContents = TableOfContentsNode.extend({
  addNodeView() {
    return ReactNodeViewRenderer(TableOfContentsView)
  }
})
