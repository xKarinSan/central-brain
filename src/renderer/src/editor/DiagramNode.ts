import { Node } from '@tiptap/core'
import { DIAGRAM_HREF, diagramHref } from '@shared/diagramLink'

/**
 * A diagram block: a read-only view of a diagram in the vault (plan 12). Stored as a link alone in
 * a paragraph, `[Title](diagram:<uuid>)`, so the file stays plain Markdown. The note refers to the
 * diagram by id only. Schema and Markdown only: the card is in DiagramBlock.tsx.
 */
export const DiagramNode = Node.create({
  name: 'diagramBlock',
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
        priority: 205, // before the child page row (200) and the plain paragraph
        getAttrs: (el) => {
          if (['LI', 'TD', 'TH'].includes((el as HTMLElement).parentElement?.nodeName ?? ''))
            return false
          const nodes = Array.from((el as HTMLElement).childNodes)
          if (nodes.length !== 1 || nodes[0].nodeName !== 'A') return false
          const a = nodes[0] as HTMLElement
          const match = DIAGRAM_HREF.exec(a.getAttribute('href') ?? '')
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
        { href: diagramHref(node.attrs.id as string) },
        (node.attrs.title as string) || 'Diagram'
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
          const title = (node.attrs.title || 'Diagram').replace(/([[\]\\])/g, '\\$1')
          state.write(`[${title}](${diagramHref(node.attrs.id)})`)
          state.closeBlock(node)
        },
        parse: {}
      }
    }
  }
})
