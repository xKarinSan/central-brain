import Highlight from '@tiptap/extension-highlight'
import Placeholder from '@tiptap/extension-placeholder'
import StarterKit from '@tiptap/starter-kit'
import type { AnyExtension } from '@tiptap/core'
import { Markdown } from 'tiptap-markdown'
import { ChildPage } from './ChildPage'
import { ChildPageNode } from './ChildPageNode'
import { SlashCommand } from './SlashCommand'

/** Shared by the live editor and the round-trip tests, so both parse and serialize the same way. */
export function baseExtensions(childPage: AnyExtension = ChildPageNode): AnyExtension[] {
  return [
    childPage,
    StarterKit.configure({ link: { openOnClick: false, autolink: true } }),
    Highlight,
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
    ...baseExtensions(ChildPage.configure({ parentId: noteId })),
    Placeholder.configure({
      placeholder: ({ node }) => (node.type.name === 'paragraph' ? 'Type / for blocks' : '')
    }),
    SlashCommand
  ]
}
