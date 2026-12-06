import { Node } from '@tiptap/core'
import { parseYouTube } from './videoUrl'

/**
 * A YouTube video block. Stored as a paragraph holding only the video's address, so the file stays
 * plain Markdown and the address still works as a link in any other editor. Schema and Markdown
 * only: the player is in VideoBlock.tsx. It is read before the link preview card (190), so a
 * YouTube address is never a card.
 */
export const VideoNode = Node.create({
  name: 'video',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return { url: { default: '' } }
  },

  parseHTML() {
    return [
      {
        tag: 'p',
        priority: 195,
        getAttrs: (el) => {
          if (['LI', 'TD', 'TH'].includes((el as HTMLElement).parentElement?.nodeName ?? ''))
            return false
          const nodes = Array.from((el as HTMLElement).childNodes)
          if (nodes.length !== 1) return false
          const only = nodes[0]
          let url = ''
          if (only.nodeName === 'A') {
            const href = (only as HTMLElement).getAttribute('href') ?? ''
            if ((only.textContent ?? '').trim() === href) url = href
          } else if (only.nodeType === 3) {
            url = (only.textContent ?? '').trim()
          }
          return parseYouTube(url) ? { url } : false
        }
      }
    ]
  },

  renderHTML({ node }) {
    const url = node.attrs.url as string
    return ['p', ['a', { href: url }, url]]
  },

  addStorage() {
    return {
      markdown: {
        serialize(
          state: { write: (text: string) => void; closeBlock: (node: unknown) => void },
          node: { attrs: { url: string } }
        ) {
          state.write(node.attrs.url)
          state.closeBlock(node)
        },
        parse: {}
      }
    }
  }
})
