import Image from '@tiptap/extension-image'

interface MarkdownState {
  write: (text: string) => void
  closeBlock: (node: unknown) => void
}

/**
 * An image block. Stored as `![alt](files/<name>)` on its own line. Schema and Markdown only: the
 * React view, paste and drop live in ImageBlock.tsx and ImageUpload.ts, so tests can use this
 * without a DOM view.
 */
export const ImageNode = Image.extend({
  addStorage() {
    return {
      markdown: {
        serialize(state: MarkdownState, node: { attrs: { src: string; alt?: string } }) {
          const alt = (node.attrs.alt ?? '').replace(/([[\]\\])/g, '\\$1')
          state.write(`![${alt}](${node.attrs.src})`)
          state.closeBlock(node)
        },
        parse: {}
      }
    }
  }
}).configure({ inline: false, allowBase64: false })
