import type { Editor, Range } from '@tiptap/core'

export interface SlashItem {
  title: string
  /** Short glyph shown in the icon tile. */
  icon: string
  keywords: string[]
  run: (editor: Editor, range: Range) => void
}

const start = (editor: Editor, range: Range): ReturnType<Editor['chain']> =>
  editor.chain().focus().deleteRange(range)

export const slashItems: SlashItem[] = [
  {
    title: 'Text',
    icon: 'Aa',
    keywords: ['paragraph', 'plain'],
    run: (e, r) => start(e, r).setParagraph().run()
  },
  {
    title: 'Heading 1',
    icon: 'H1',
    keywords: ['h1', 'title'],
    run: (e, r) => start(e, r).setHeading({ level: 1 }).run()
  },
  {
    title: 'Heading 2',
    icon: 'H2',
    keywords: ['h2', 'subtitle'],
    run: (e, r) => start(e, r).setHeading({ level: 2 }).run()
  },
  {
    title: 'Heading 3',
    icon: 'H3',
    keywords: ['h3'],
    run: (e, r) => start(e, r).setHeading({ level: 3 }).run()
  },
  {
    title: 'Bulleted list',
    icon: '•',
    keywords: ['ul', 'unordered', 'bullet'],
    run: (e, r) => start(e, r).toggleBulletList().run()
  },
  {
    title: 'Numbered list',
    icon: '1.',
    keywords: ['ol', 'ordered'],
    run: (e, r) => start(e, r).toggleOrderedList().run()
  }
]

export function filterSlashItems(items: SlashItem[], query: string): SlashItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return items
  return items.filter(
    (i) => i.title.toLowerCase().includes(q) || i.keywords.some((k) => k.includes(q))
  )
}
