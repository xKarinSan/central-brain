import { EditorContent, useEditor } from '@tiptap/react'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import type { NoteContent } from '@shared/api'
import { editorExtensions } from '../editor/extensions'
import { useVaultStore } from '../store/vaultStore'

/** The page has to look unchanged for this long, in polls, before it counts as finished. */
const QUIET_POLLS = 3
const POLL_MS = 100
const GIVE_UP_MS = 15_000

/**
 * The page a hidden window loads to make a PDF. It shows one note read-only, with the same editor,
 * fonts and styles as the screen but none of the app chrome. When images, diagrams and link cards
 * have all finished loading it sets `data-print-ready` on the body, which is the main process's
 * cue to print.
 */
export function PrintPage(): React.JSX.Element {
  const { id = '' } = useParams()
  const tree = useVaultStore((s) => s.tree)
  const refresh = useVaultStore((s) => s.refresh)
  const [loaded, setLoaded] = useState<{ id: string; note: NoteContent | null } | null>(null)

  useEffect(() => {
    let live = true
    void refresh() // child page rows need the tree to hide trashed children
    window.api.note
      .read(id)
      .then((note) => live && setLoaded({ id, note }))
      .catch(() => live && setLoaded({ id, note: null }))
    return () => {
      live = false
    }
  }, [id, refresh])

  if (loaded?.id !== id || !tree) return <div />
  if (!loaded.note) return <PrintReady>This note could not be found.</PrintReady>
  return <PrintView note={loaded.note} />
}

/** Marks the page ready straight away, for a page with nothing to wait for. */
function PrintReady({ children }: { children: React.ReactNode }): React.JSX.Element {
  useEffect(() => {
    document.body.dataset.printReady = '1'
  }, [])
  return <div className="p-8 text-neutral-500">{children}</div>
}

function PrintView({ note }: { note: NoteContent }): React.JSX.Element {
  const editor = useEditor(
    {
      extensions: editorExtensions(note.id, { editable: false }),
      content: note.markdown,
      editable: false,
      editorProps: { attributes: { class: 'note-editor' } }
    },
    [note.id]
  )

  useEffect(() => {
    if (!editor) return
    let stopped = false
    let quiet = 0
    const started = Date.now()
    const poll = async (): Promise<void> => {
      await document.fonts.ready
      if (stopped) return
      const root = document.querySelector('.print-root')
      const busy =
        !root ||
        root.querySelector('[data-loading], [data-mermaid-rendering]') !== null ||
        Array.from(root.querySelectorAll('img')).some((img) => !img.complete)
      quiet = busy ? 0 : quiet + 1
      if (quiet >= QUIET_POLLS || Date.now() - started > GIVE_UP_MS) {
        requestAnimationFrame(() => {
          document.body.dataset.printReady = '1'
        })
      } else {
        setTimeout(() => void poll(), POLL_MS)
      }
    }
    void poll()
    return () => {
      stopped = true
    }
  }, [editor])

  return (
    <article className="print-root print-mode bg-white text-neutral-900">
      <h1 className="mb-4 text-5xl font-bold tracking-tight">{note.title.trim() || 'Untitled'}</h1>
      <EditorContent editor={editor} />
    </article>
  )
}
