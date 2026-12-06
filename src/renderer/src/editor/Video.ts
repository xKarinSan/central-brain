import { ReactNodeViewRenderer } from '@tiptap/react'
import { VideoBlock } from './VideoBlock'
import { VideoNode } from './VideoNode'

/** The video block with its React view. It needs the note's id to save snapshots. */
export const Video = VideoNode.extend<{ noteId: string }>({
  addOptions() {
    return { ...this.parent?.(), noteId: '' }
  },
  addNodeView() {
    return ReactNodeViewRenderer(VideoBlock)
  }
})
