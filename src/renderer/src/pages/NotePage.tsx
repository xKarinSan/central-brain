import { EditorContent, useEditor } from '@tiptap/react'
import type { Editor } from '@tiptap/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { NoteContent } from '@shared/api'
import { TrashIcon } from '../components/Icons'
import { BubbleToolbar } from '../editor/BubbleToolbar'
import { editorExtensions } from '../editor/extensions'
import { findNote, findNoteAncestors } from '../lib/tree'
import { useVaultStore } from '../store/vaultStore'

/** Quiet time after the last change before the note is written to disk. */
const AUTOSAVE_MS = 1500

type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error'

const STATUS_TEXT: Record<SaveStatus, string> = {
  saved: 'Saved locally',
  dirty: 'Unsaved changes',
  saving: 'Saving...',
  error: 'Save failed'
}

const getMarkdown = (editor: Editor): string =>
  (editor.storage as unknown as { markdown: { getMarkdown: () => string } }).markdown.getMarkdown()

export function NotePage(): React.JSX.Element {
  const { id = '' } = useParams()
  // Tagged with the id it was loaded for, so navigating shows nothing stale and needs no reset.
  const [loaded, setLoaded] = useState<{ id: string; note: NoteContent | null } | null>(null)

  useEffect(() => {
    let live = true
    window.api.note
      .read(id)
      .then((note) => live && setLoaded({ id, note }))
      .catch(() => live && setLoaded({ id, note: null }))
    return () => {
      live = false
    }
  }, [id])

  if (loaded?.id !== id) return <div />
  if (!loaded.note)
    return <div className="px-24 py-14 text-neutral-500">This note could not be found.</div>
  return <NoteView key={id} note={loaded.note} />
}

function NoteView({ note }: { note: NoteContent }): React.JSX.Element {
  const navigate = useNavigate()
  const tree = useVaultStore((s) => s.tree)
  const refresh = useVaultStore((s) => s.refresh)
  const [title, setTitle] = useState(note.title)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [menuOpen, setMenuOpen] = useState(false)

  // What the next save will write. `dirty` is set by edits and cleared when a save starts.
  const latest = useRef({ markdown: note.markdown, title: note.title })
  const serialized = useRef(note.markdown)
  const dirty = useRef(false)
  const titleDirty = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const flush = useCallback(async (): Promise<void> => {
    clearTimeout(timer.current)
    if (!dirty.current) return
    dirty.current = false
    const sendTitle = titleDirty.current && latest.current.title.trim() !== ''
    titleDirty.current = false
    setStatus('saving')
    try {
      await window.api.note.save(
        note.id,
        latest.current.markdown,
        sendTitle ? latest.current.title.trim() : undefined
      )
      if (!dirty.current) setStatus('saved')
      if (sendTitle) void refresh()
    } catch {
      dirty.current = true
      setStatus('error')
    }
  }, [note.id, refresh])

  const schedule = useCallback((): void => {
    dirty.current = true
    setStatus('dirty')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), AUTOSAVE_MS)
  }, [flush])

  const editor = useEditor(
    {
      extensions: editorExtensions(note.id),
      content: note.markdown,
      editorProps: {
        attributes: { class: 'note-editor outline-none' },
        // Links do not open on a plain click, which would get in the way of editing. Ctrl or Cmd
        // plus click opens them in the system browser.
        handleClick: (_view, _pos, event) => {
          if (!event.ctrlKey && !event.metaKey) return false
          const href = (event.target as HTMLElement).closest('a')?.getAttribute('href') ?? ''
          if (!/^(https?:|mailto:)/i.test(href)) return false
          window.open(href, '_blank', 'noopener')
          return true
        }
      },
      // The serialized form of what is on screen. Editor housekeeping (such as the trailing empty
      // paragraph) fires updates that change nothing in the file, and those must not save.
      onCreate: ({ editor: e }) => {
        serialized.current = getMarkdown(e)
      },
      onUpdate: ({ editor: e }) => {
        const markdown = getMarkdown(e)
        if (markdown === serialized.current) return
        serialized.current = markdown
        latest.current.markdown = markdown
        schedule()
      }
    },
    [note.id]
  )

  // Flush on navigation (unmount) and when the window closes.
  useEffect(() => {
    const onUnload = (): void => void flush()
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      void flush()
    }
  }, [flush])

  const ancestors = tree ? (findNoteAncestors(tree.notes, note.id) ?? []) : []
  const crumbs = ancestors.map((a) => ({
    id: a,
    title: findNote(tree?.notes ?? [], a)?.title ?? ''
  }))
  const parentId = ancestors.length > 0 ? ancestors[ancestors.length - 1] : null

  const moveToTrash = async (): Promise<void> => {
    await flush()
    await window.api.vault.trash(note.id)
    await refresh()
    navigate(parentId ? `/note/${parentId}` : '/')
  }

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 flex h-12 items-center justify-between border-b border-neutral-100 bg-white/90 px-6 text-sm backdrop-blur">
        <nav className="flex min-w-0 items-center gap-2 text-neutral-500" aria-label="Breadcrumb">
          {crumbs.map((c) => (
            <span key={c.id} className="flex items-center gap-2">
              <Link to={`/note/${c.id}`} className="hover:text-neutral-900">
                {c.title}
              </Link>
              <span>/</span>
            </span>
          ))}
          <span className="truncate font-medium text-neutral-900">
            {title.trim() || 'Untitled'}
          </span>
        </nav>
        <div className="flex items-center gap-5 text-neutral-500">
          <span role="status" className={status === 'error' ? 'text-red-600' : ''}>
            {STATUS_TEXT[status]}
          </span>
          <button
            className="flex items-center gap-1.5 hover:text-neutral-900"
            onClick={() => void moveToTrash()}
          >
            <TrashIcon /> Move to trash
          </button>
          <div className="relative">
            <button
              aria-label="More actions"
              className="px-1 hover:text-neutral-900"
              onClick={() => setMenuOpen((o) => !o)}
            >
              ···
            </button>
            {menuOpen && (
              <div
                className="absolute right-0 top-8 w-52 rounded-lg border border-neutral-200 bg-white p-1 shadow-lg"
                onMouseLeave={() => setMenuOpen(false)}
              >
                <button
                  className="w-full rounded-md px-3 py-1.5 text-left text-red-600 hover:bg-neutral-100"
                  onClick={() => void moveToTrash()}
                >
                  Move to trash
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <article className="mx-auto w-full max-w-[880px] px-24 pb-48 pt-14">
        <input
          value={title}
          placeholder="Untitled"
          aria-label="Title"
          onChange={(e) => {
            setTitle(e.target.value)
            latest.current.title = e.target.value
            titleDirty.current = true
            schedule()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              editor?.commands.focus('start')
            }
          }}
          className="mb-4 w-full bg-transparent text-5xl font-bold tracking-tight outline-none placeholder:text-neutral-300"
        />
        {editor && <BubbleToolbar editor={editor} />}
        <EditorContent editor={editor} />
      </article>
    </div>
  )
}
