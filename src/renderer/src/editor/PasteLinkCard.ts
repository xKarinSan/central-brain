import { Extension } from '@tiptap/core'
import type { Editor } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { parseYouTube } from './videoUrl'

const WEB_URL = /^https?:\/\/\S+$/i

/**
 * Turns a pasted web address into a link preview card (a YouTube address into a video block) when it lands in an empty top-level
 * paragraph. Returns false (so the normal paste runs) for anything else: selected text, a
 * paragraph that already has text, list items, table cells, or text that is not a single address.
 * Making a link on selected text never creates a card; this paste is how a card is made.
 */
export function pasteUrlAsCard(editor: Editor, text: string): boolean {
  const url = text.trim()
  const type = parseYouTube(url) ? editor.schema.nodes.video : editor.schema.nodes.linkPreview
  if (!type || !WEB_URL.test(url)) return false
  const { selection } = editor.state
  const { $from } = selection
  if (!selection.empty || $from.depth !== 1) return false
  const paragraph = $from.parent
  if (paragraph.type.name !== 'paragraph' || paragraph.content.size > 0) return false
  const tr = editor.state.tr.replaceRangeWith($from.before(), $from.after(), type.create({ url }))
  editor.view.dispatch(tr.scrollIntoView())
  return true
}

export const PasteLinkCard = Extension.create({
  name: 'pasteLinkCard',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handlePaste: (_view, event) =>
            pasteUrlAsCard(this.editor, event.clipboardData?.getData('text/plain') ?? '')
        }
      })
    ]
  }
})
