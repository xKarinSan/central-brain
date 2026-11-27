import { ReactNodeViewRenderer } from '@tiptap/react'
import { LinkPreviewCard } from './LinkPreviewCard'
import { LinkPreviewNode } from './LinkPreviewNode'

/** The link preview block with its React card. */
export const LinkPreview = LinkPreviewNode.extend({
  addNodeView() {
    return ReactNodeViewRenderer(LinkPreviewCard)
  }
})
