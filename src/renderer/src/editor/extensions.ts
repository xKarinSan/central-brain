import Highlight from '@tiptap/extension-highlight'
import Placeholder from '@tiptap/extension-placeholder'
import StarterKit from '@tiptap/starter-kit'
import type { AnyExtension } from '@tiptap/core'
import { Markdown } from 'tiptap-markdown'
import { CodeBlock } from './CodeBlock'
import { CodeBlockNode } from './CodeBlockNode'
import { Arrows } from './Arrows'
import { BlockDrop } from './blockDrop'
import { BlockSelection } from './BlockSelection'
import { Comments } from './Comments'
import { blockHandle } from './blockHandle'
import { ChildPage } from './ChildPage'
import { ChildPageNode } from './ChildPageNode'
import { NoteImage } from './Image'
import { LinkPreview } from './LinkPreview'
import { LinkPreviewNode } from './LinkPreviewNode'
import { ImageNode } from './ImageNode'
import { Diagram } from './Diagram'
import { DiagramNode } from './DiagramNode'
import { Video } from './Video'
import { VideoSeek } from './VideoSeek'
import { VideoNode } from './VideoNode'
import { PasteClip } from './PasteClip'
import { PasteLinkCard } from './PasteLinkCard'
import { SlashCommand } from './SlashCommand'
import { BlockTypeKeys } from './BlockTypeKeys'
import { BlockIndent, BlockIndentKeys } from './BlockIndent'
import { KeepScrollOnTab, KeepTabInEditor } from './KeepTabInEditor'
import { TableOfContents } from './TableOfContents'
import { TableOfContentsNode } from './TableOfContentsNode'
import { tableExtensions } from './TableNodes'
import { toggleExtensions } from './Toggle'

/** Shared by the live editor and the round-trip tests, so both parse and serialize the same way. */
export function baseExtensions(
  views: {
    childPage?: AnyExtension
    image?: AnyExtension
    codeBlock?: AnyExtension
    linkPreview?: AnyExtension
    video?: AnyExtension
    diagram?: AnyExtension
    toc?: AnyExtension
  } = {}
): AnyExtension[] {
  return [
    views.childPage ?? ChildPageNode,
    views.image ?? ImageNode,
    views.codeBlock ?? CodeBlockNode,
    views.linkPreview ?? LinkPreviewNode,
    views.video ?? VideoNode,
    views.diagram ?? DiagramNode,
    views.toc ?? TableOfContentsNode,
    StarterKit.configure({
      codeBlock: false,
      dropcursor: false, // BlockDrop draws its own line, at the place the block will really land
      link: { openOnClick: false, autolink: true }
    }),
    Highlight,
    Arrows,
    BlockIndent,
    BlockTypeKeys,
    BlockIndentKeys,
    KeepTabInEditor,
    KeepScrollOnTab,
    ...toggleExtensions,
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

/** The editor's full set. `editable: false` (the print page) leaves out the block grip and drop. */
export function editorExtensions(noteId: string, { editable = true } = {}): AnyExtension[] {
  return [
    ...baseExtensions({
      childPage: ChildPage.configure({ parentId: noteId }),
      image: NoteImage.configure({ noteId }),
      codeBlock: CodeBlock,
      linkPreview: LinkPreview,
      video: Video.configure({ noteId }),
      diagram: Diagram.configure({ noteId }),
      toc: TableOfContents
    }),
    Placeholder.configure({
      placeholder: ({ node }) => (node.type.name === 'paragraph' ? 'Type / for blocks' : '')
    }),
    SlashCommand,
    PasteClip.configure({ noteId }),
    PasteLinkCard,
    ...(editable ? [BlockDrop, blockHandle(), Comments, VideoSeek, BlockSelection] : [])
  ]
}
