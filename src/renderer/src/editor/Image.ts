import { Plugin } from '@tiptap/pm/state'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { topLevelDropPos } from './blockDrop'
import { ImageBlock } from './ImageBlock'
import { insertImageFiles, isImageFile } from './imageUpload'
import { ImageNode } from './ImageNode'

/** The image block with its React view, plus paste and drop of image files into the page. */
export const NoteImage = ImageNode.extend<{ noteId: string }>({
  addOptions() {
    return { ...this.parent?.(), noteId: '' }
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageBlock)
  },
  addProseMirrorPlugins() {
    const { editor } = this
    const noteId = this.options.noteId
    const imagesIn = (list: FileList | null | undefined): File[] =>
      Array.from(list ?? []).filter(isImageFile)
    return [
      new Plugin({
        props: {
          handlePaste: (_view, event) => {
            const files = imagesIn(event.clipboardData?.files)
            if (files.length === 0) return false
            void insertImageFiles(editor, noteId, files)
            return true
          },
          handleDrop: (view, event) => {
            const files = imagesIn(event.dataTransfer?.files)
            if (files.length === 0) return false
            // between blocks, like a dragged block, so the image never splits a paragraph
            const at = topLevelDropPos(view, event.clientX, event.clientY)
            void insertImageFiles(editor, noteId, files, at ?? undefined)
            return true
          }
        }
      })
    ]
  }
})
