import Image from '@tiptap/extension-image'

interface MarkdownState {
  write: (text: string) => void
  closeBlock: (node: unknown) => void
}

/**
 * Alt text that is safe between `![` and `]`. The Markdown parser drops escaped characters from
 * alt text (`\[` comes back as nothing), so balanced brackets are written as they are, which
 * round-trips. Unbalanced ones would end the alt text early, so they become parentheses.
 */
export function safeAlt(alt: string): string {
  let depth = 0
  for (const ch of alt) {
    if (ch === '[') depth++
    else if (ch === ']' && --depth < 0) break
  }
  const balanced = depth === 0
  return alt
    .replace(/\\/g, '/')
    .replace(/[[\]]/g, (ch) => (balanced ? ch : ch === '[' ? '(' : ')'))
    .replace(/\r?\n/g, ' ')
}

/**
 * An image block. Stored as `![alt](files/<name>)` on its own line. Schema and Markdown only: the
 * React view, paste and drop live in ImageBlock.tsx and imageUpload.ts, so tests can use this
 * without a DOM view.
 */
export const ImageNode = Image.extend({
  addStorage() {
    return {
      markdown: {
        serialize(state: MarkdownState, node: { attrs: { src: string; alt?: string } }) {
          state.write(`![${safeAlt(node.attrs.alt ?? '')}](${node.attrs.src})`)
          state.closeBlock(node)
        },
        parse: {}
      }
    }
  }
}).configure({ inline: false, allowBase64: false })
