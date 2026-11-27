import { Node } from '@tiptap/core'

const WEB_URL = /^https?:\/\/\S+$/i

/**
 * A link preview card. Stored as a paragraph holding only the URL, so the file stays plain
 * Markdown and the URL still works as a link in any other editor. The card itself is drawn from the
 * preview cache. Schema and Markdown only: the card is in LinkPreviewCard.tsx.
 */
export const LinkPreviewNode = Node.create({
  name: 'linkPreview',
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
        priority: 190,
        getAttrs: (el) => {
          // A card is a block; a list item or table cell cannot hold one in place of its paragraph.
          if (['LI', 'TD', 'TH'].includes((el as HTMLElement).parentElement?.nodeName ?? ''))
            return false
          const nodes = Array.from((el as HTMLElement).childNodes)
          if (nodes.length !== 1) return false
          const only = nodes[0]
          let url = ''
          if (only.nodeName === 'A') {
            // <https://x> or [https://x](https://x): the visible text is the address itself
            const href = (only as HTMLElement).getAttribute('href') ?? ''
            if ((only.textContent ?? '').trim() === href) url = href
          } else if (only.nodeType === 3) {
            url = (only.textContent ?? '').trim()
          }
          return WEB_URL.test(url) ? { url } : false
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
