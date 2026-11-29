import { Node } from '@tiptap/core'

/**
 * A table of contents block. Stored as a paragraph holding only `[TOC]`, which other Markdown tools
 * show as plain text, and the list itself is drawn from the page's headings. Schema and Markdown
 * only: the list is in TableOfContentsView.tsx.
 */
export const TableOfContentsNode = Node.create({
  name: 'tableOfContents',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  parseHTML() {
    return [
      {
        tag: 'p',
        priority: 195,
        getAttrs: (el) => {
          // A list item or table cell keeps its paragraph, so `[TOC]` there stays text.
          if (['LI', 'TD', 'TH'].includes((el as HTMLElement).parentElement?.nodeName ?? ''))
            return false
          return (el as HTMLElement).textContent?.trim() === '[TOC]' && el.children.length === 0
            ? null
            : false
        }
      }
    ]
  },

  renderHTML() {
    return ['p', '[TOC]']
  },

  addStorage() {
    return {
      markdown: {
        serialize(
          state: { write: (text: string) => void; closeBlock: (node: unknown) => void },
          node: unknown
        ) {
          state.write('[TOC]')
          state.closeBlock(node)
        },
        parse: {}
      }
    }
  }
})
