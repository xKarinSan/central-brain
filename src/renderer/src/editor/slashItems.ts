import type { Editor, Range } from '@tiptap/core'
import { openTablePicker } from './tablePicker'
import { pickAndInsertImages } from './imageUpload'
import { turnInto } from './blockTypes'
import { newDiagramInPage, openDiagramPicker } from './diagramInPage'
import { findNote } from '../lib/tree'
import { useVaultStore } from '../store/vaultStore'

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
    title: 'Page (child)',
    icon: '▯',
    keywords: ['page', 'child', 'subpage', 'sub-page'],
    run: (e, r) => {
      const parentId = e.extensionManager.extensions.find((x) => x.name === 'childPage')?.options
        .parentId as string | undefined
      if (!parentId) return
      e.chain().focus().deleteRange(r).run()
      void useVaultStore
        .getState()
        .createItem('note', parentId)
        .then((id) => {
          const tree = useVaultStore.getState().tree
          const title = (tree && findNote(tree.notes, id)?.title) || 'untitled'
          e.chain().focus().insertContent({ type: 'childPage', attrs: { id, title } }).run()
          // The open page saves itself when it unmounts, so the new row is written first.
          window.location.hash = `#/note/${id}`
        })
    }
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
  },
  {
    title: 'Image',
    icon: '▣',
    keywords: ['picture', 'photo', 'upload', 'png', 'jpg'],
    run: (e, r) => {
      const noteId = e.extensionManager.extensions.find((x) => x.name === 'image')?.options
        .noteId as string | undefined
      e.chain().focus().deleteRange(r).run()
      if (noteId) pickAndInsertImages(e, noteId)
    }
  },
  {
    title: 'Video',
    icon: '▶',
    keywords: ['youtube', 'embed', 'player', 'snapshot'],
    run: (e, r) =>
      start(e, r)
        .insertContent({ type: 'video', attrs: { url: '' } })
        .run()
  },
  {
    title: 'Diagram (new)',
    icon: '◇',
    keywords: ['excalidraw', 'draw', 'canvas', 'sketch', 'whiteboard', 'new'],
    run: (e, r) => {
      e.chain().focus().deleteRange(r).run()
      void newDiagramInPage(e).catch(() => {})
    }
  },
  {
    title: 'Diagram (existing)',
    icon: '◈',
    keywords: ['excalidraw', 'draw', 'canvas', 'embed', 'insert', 'show'],
    run: (e, r) => {
      e.chain().focus().deleteRange(r).run()
      openDiagramPicker()
    }
  },
  {
    title: 'Code',
    icon: '{ }',
    keywords: ['snippet', 'mermaid', 'diagram', 'pre'],
    run: (e, r) => start(e, r).setCodeBlock().run()
  },
  {
    title: 'Toggle',
    icon: '▸',
    keywords: ['collapse', 'fold', 'details', 'expand', 'dropdown'],
    run: (e, r) => {
      e.chain().focus().deleteRange(r).run()
      turnInto(e, 'toggle')
    }
  },
  {
    title: 'Table of contents',
    icon: '☰',
    keywords: ['toc', 'contents', 'outline', 'headings', 'index'],
    run: (e, r) => start(e, r).insertContent({ type: 'tableOfContents' }).run()
  },
  {
    title: 'Table',
    icon: '▦',
    keywords: ['grid', 'rows', 'columns', 'spreadsheet'],
    run: (e, r) => {
      e.chain().focus().deleteRange(r).run()
      openTablePicker(e)
    }
  }
]

export function filterSlashItems(items: SlashItem[], query: string): SlashItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return items
  return items.filter(
    (i) => i.title.toLowerCase().includes(q) || i.keywords.some((k) => k.includes(q))
  )
}
