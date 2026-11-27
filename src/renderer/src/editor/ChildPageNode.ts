import { Node } from '@tiptap/core'

/** `./<child-uuid>/main.md`, the link form a child page is stored in. */
export const CHILD_HREF = /^\.\/([0-9a-fA-F-]{36})\/main\.md$/

/**
 * A child page row. Stored as a link line, `[Title](./<child-uuid>/main.md)`, so the file stays
 * plain Markdown. Schema and Markdown only: the React row lives in ChildPage.tsx so tests can use
 * this without a DOM view.
 */
export const ChildPageNode = Node.create({
  name: 'childPage',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return { id: { default: '' }, title: { default: '' } }
  },

  parseHTML() {
    return [
      {
        tag: 'p',
        priority: 200, // before the plain paragraph rule
        getAttrs: (el) => {
          const nodes = Array.from((el as HTMLElement).childNodes)
          if (nodes.length !== 1) return false
          const a = nodes[0] as HTMLElement
          if (a.nodeName !== 'A') return false
          const match = CHILD_HREF.exec(a.getAttribute('href') ?? '')
          return match ? { id: match[1], title: a.textContent ?? '' } : false
        }
      }
    ]
  },

  renderHTML({ node }) {
    return [
      'p',
      [
        'a',
        { href: `./${node.attrs.id as string}/main.md` },
        (node.attrs.title as string) || 'Untitled'
      ]
    ]
  },

  addStorage() {
    return {
      markdown: {
        serialize(
          state: { write: (text: string) => void; closeBlock: (node: unknown) => void },
          node: { attrs: { id: string; title: string } }
        ) {
          const title = (node.attrs.title || 'Untitled').replace(/([[\]\\])/g, '\\$1')
          state.write(`[${title}](./${node.attrs.id}/main.md)`)
          state.closeBlock(node)
        },
        parse: {}
      }
    }
  }
})
