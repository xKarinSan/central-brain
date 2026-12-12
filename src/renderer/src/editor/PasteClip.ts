import { Extension } from '@tiptap/core'
import type { Editor } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { CLIP_MARKER_ATTR } from '@shared/api'
import { lastCopiedClip } from '../clip/clipActions'

const MARKER = new RegExp(`${CLIP_MARKER_ATTR}="([\\w-]+)"`)

/**
 * The id of the clip a paste carries: the marker in the clipboard's HTML, or, when the marker did
 * not survive the clipboard, the clip this window copied last if the pasted text is exactly its
 * Markdown. Null for any other paste.
 */
export function pastedClipId(
  html: string,
  text: string,
  last: { id: string; markdown: string } | null
): string | null {
  const marked = MARKER.exec(html)?.[1]
  if (marked) return marked
  if (last && text.trim() !== '' && text.trim() === last.markdown.trim()) return last.id
  return null
}

/**
 * Pastes a clip copied from a website (plan 10) as note blocks, with its images stored in this
 * note. Returns false for any other paste, so the normal paste runs. When the clip has gone (a
 * newer capture replaced it), the pasted text is inserted as plain Markdown instead.
 */
export function pasteClip(editor: Editor, noteId: string, data: DataTransfer | null): boolean {
  if (!data || !editor.isEditable) return false
  const text = data.getData('text/plain')
  const id = pastedClipId(data.getData('text/html'), text, lastCopiedClip())
  if (!id) return false
  void (async () => {
    try {
      const clip = await window.api.clip.read()
      if (!clip || clip.id !== id) throw new Error('The copied clip has been replaced')
      const markdown = await window.api.clip.pasteInto(noteId)
      editor.chain().focus().insertContent(markdown).run()
    } catch {
      editor.chain().focus().insertContent(text).run()
    }
  })()
  return true
}

export const PasteClip = Extension.create<{ noteId: string }>({
  name: 'pasteClip',

  addOptions() {
    return { noteId: '' }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handlePaste: (_view, event) =>
            pasteClip(this.editor, this.options.noteId, event.clipboardData)
        }
      })
    ]
  }
})
