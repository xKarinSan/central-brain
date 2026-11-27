import Highlight from '@tiptap/extension-highlight'
import Placeholder from '@tiptap/extension-placeholder'
import StarterKit from '@tiptap/starter-kit'
import type { AnyExtension } from '@tiptap/core'
import { Markdown } from 'tiptap-markdown'
import { CodeBlock } from './CodeBlock'
import { CodeBlockNode } from './CodeBlockNode'
import { ChildPage } from './ChildPage'
import { ChildPageNode } from './ChildPageNode'
import { NoteImage } from './Image'
import { ImageNode } from './ImageNode'
import { SlashCommand } from './SlashCommand'
import { tableExtensions } from './TableNodes'

/** Shared by the live editor and the round-trip tests, so both parse and serialize the same way. */
export function baseExtensions(
  views: { childPage?: AnyExtension; image?: AnyExtension; codeBlock?: AnyExtension } = {}
): AnyExtension[] {
  return [
    views.childPage ?? ChildPageNode,
    views.image ?? ImageNode,
    views.codeBlock ?? CodeBlockNode,
    StarterKit.configure({ codeBlock: false, link: { openOnClick: false, autolink: true } }),
    Highlight,
    ...tableExtensions(),
    Markdown.configure({
      html: true, // underline and highlight are stored as <u> and <mark>
      tightLists: true,
      bulletListMarker: '-',
      linkify: false,
      breaks: false
    })
  ]
}

export function editorExtensions(noteId: string): AnyExtension[] {
  return [
    ...baseExtensions({
      childPage: ChildPage.configure({ parentId: noteId }),
      image: NoteImage.configure({ noteId }),
      codeBlock: CodeBlock
    }),
    Placeholder.configure({
      placeholder: ({ node }) => (node.type.name === 'paragraph' ? 'Type / for blocks' : '')
    }),
    SlashCommand
  ]
}
