import { EditorContent, useEditor } from '@tiptap/react'
import type { Editor } from '@tiptap/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import type { ExportFormat, NoteContent } from '@shared/api'
import { ExportDialog, NOTE_EXPORT_OPTIONS, PDF_ZIP_OPTION } from '../components/ExportDialog'
import { CheckIcon, CommentIcon, DownloadIcon, FileIcon, TrashIcon } from '../components/Icons'
import { isSandbox } from '../lib/sandbox'
import { onNoteChanged, registerNote } from '../mcp/holds'
import { BookmarkButton } from '../components/BookmarkButton'
import { CopyLinkButton } from '../components/CopyLinkButton'
import { BlockMarquee } from '../editor/BlockMarquee'
import { BlockMenu } from '../editor/BlockMenu'
import { DiagramPicker } from '../editor/DiagramPicker'
import { BubbleToolbar } from '../editor/BubbleToolbar'
import { COMMENTS_PANEL_WIDTH, CommentsPanel } from '../editor/CommentsPanel'
import { useComments } from '../editor/useComments'
import { LinkPopover } from '../editor/LinkPopover'
import { editorExtensions } from '../editor/extensions'
import { findNote, findNoteAncestors } from '../lib/tree'
import { useItemActions } from '../hooks/useItemActions'
import { useNewTabLinkProps } from '../hooks/useTabs'
import { useTabsStore } from '../store/tabsStore'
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
  const location = useLocation()
  const navigate = useNavigate()
  const tree = useVaultStore((s) => s.tree)
  // Tagged with the id it was loaded for, so navigating shows nothing stale and needs no reset.
  const [loaded, setLoaded] = useState<{
    id: string
    note: NoteContent | null
    version: number
  } | null>(null)

  // A note that was just created is known to be empty, so its page shows at once (title focused)
  // instead of going blank while the file is read. The flag is only in the navigation that made
  // the note; it is remembered here and removed from the history entry, so going back to the note
  // later, or reloading, reads it normally.
  const arrivedFresh = (location.state as { fresh?: boolean } | null)?.fresh === true
  const [freshId, setFreshId] = useState<string | null>(arrivedFresh ? id : null)
  if (arrivedFresh && freshId !== id) setFreshId(id)
  useEffect(() => {
    if (arrivedFresh) navigate(location.pathname, { replace: true, state: null })
  }, [arrivedFresh, location.pathname, navigate])
  const fresh = arrivedFresh || freshId === id

  // Goes up when an MCP tool changed the note, so it is read again and the page starts afresh.
  const [version, setVersion] = useState(0)
  useEffect(() => onNoteChanged(id, () => setVersion((v) => v + 1)), [id])

  useEffect(() => {
    let live = true
    window.api.note
      .read(id)
      .then((note) => live && setLoaded({ id, note, version }))
      .catch(() => live && setLoaded({ id, note: null, version }))
    return () => {
      live = false
    }
  }, [id, version])

  if (loaded?.id !== id) {
    const entry = fresh && tree ? findNote(tree.notes, id) : null
    if (!entry) return <div />
    return (
      <NoteView key={id} note={{ id, title: entry.title, markdown: '', deleted: false }} fresh />
    )
  }
  if (!loaded.note)
    return <div className="px-24 py-14 text-neutral-500">This note could not be found.</div>
  // The page shown from what a new note is known to be stays as it is when the file agrees (it is
  // empty). If it does not, the page starts again from the file, so nothing is ever hidden.
  const same = fresh && loaded.note.markdown === '' && loaded.version === 0
  return (
    <NoteView key={same ? id : `${id}:read:${loaded.version}`} note={loaded.note} fresh={same} />
  )
}

function NoteView({
  note,
  fresh = false
}: {
  note: NoteContent
  /** Just created: fade in, and put the cursor in the title. */
  fresh?: boolean
}): React.JSX.Element {
  const navigate = useNavigate()
  const tree = useVaultStore((s) => s.tree)
  const refresh = useVaultStore((s) => s.refresh)
  const { duplicate } = useItemActions()
  const [title, setTitle] = useState(note.title)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [pageEl, setPageEl] = useState<HTMLDivElement | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const menuRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const [enter] = useState(fresh) // the first value, so the fade is not cut short when `fresh` goes

  useEffect(() => () => clearTimeout(noticeTimer.current), [])

  // A new note starts in its title, selected, so typing names it. The page does not scroll to it.
  useEffect(() => {
    if (!fresh) return
    titleRef.current?.focus({ preventScroll: true })
    titleRef.current?.select()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The ... menu closes on a click outside it or on Escape.
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent): void => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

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

  const [locked, setLocked] = useState(false)
  useEffect(
    () =>
      registerNote(note.id, {
        flush: async () => {
          await flush()
          return !dirty.current
        },
        setLocked
      }),
    [note.id, flush]
  )
  // Without an update event: locking is not an edit.
  useEffect(() => {
    editor?.setEditable(!locked, false)
  }, [editor, locked])

  const comments = useComments(editor, note.id)
  const linkProps = useNewTabLinkProps()

  const ancestors = tree ? (findNoteAncestors(tree.notes, note.id) ?? []) : []
  const crumbs = ancestors.map((a) => ({
    id: a,
    title: findNote(tree?.notes ?? [], a)?.title ?? ''
  }))
  const hasChildPages = (findNote(tree?.notes ?? [], note.id)?.children.length ?? 0) > 0
  const parentId = ancestors.length > 0 ? ancestors[ancestors.length - 1] : null

  const moveToTrash = async (): Promise<void> => {
    await flush()
    await window.api.vault.trash(note.id)
    await refresh()
    useTabsStore.getState().closeFor(`/note/${note.id}`)
    navigate(parentId ? `/note/${parentId}` : '/')
  }

  const duplicateNote = async (): Promise<void> => {
    setMenuOpen(false)
    await flush() // the copy is made from what is on disk, so save pending edits first
    await duplicate({ id: note.id, kind: 'note' })
  }

  /** Replaces the save status for a few seconds, e.g. "Exported Architecture.md". */
  const showNotice = (text: string, error = false): void => {
    clearTimeout(noticeTimer.current)
    setNotice({ text, error })
    noticeTimer.current = setTimeout(() => setNotice(null), 4000)
  }

  const runExport = async (format: ExportFormat): Promise<void> => {
    setExportOpen(false)
    await flush() // the file on disk is what gets exported, so save pending edits first
    showNotice(
      format === 'pdf-zip'
        ? 'Preparing the PDFs, one per page...'
        : format === 'pdf'
          ? 'Preparing the PDF...'
          : 'Exporting...'
    )
    try {
      const result = await window.api.note.export(note.id, format)
      if (result.status === 'saved') {
        const skipped = result.skipped ?? []
        showNotice(
          skipped.length > 0
            ? `Exported ${result.fileName}, without: ${skipped.join(', ')}`
            : `Exported ${result.fileName}`,
          skipped.length > 0
        )
      } else setNotice(null) // the Save As dialog was cancelled
    } catch {
      showNotice('Export failed', true)
    }
  }

  const showInFolder = async (): Promise<void> => {
    setMenuOpen(false)
    await flush()
    await window.api.vault
      .revealInFolder(note.id)
      .catch(() => showNotice('Could not open the folder', true))
  }

  return (
    <div
      ref={setPageEl}
      className={`flex min-h-full flex-col ${enter ? 'page-enter' : ''}`}
      style={{ paddingRight: comments.open ? COMMENTS_PANEL_WIDTH : 0 }}
    >
      <header className="sticky top-0 z-10 flex h-12 items-center justify-between gap-3 border-b border-neutral-100 bg-white px-4 text-sm min-[900px]:px-6">
        <nav className="flex min-w-0 items-center gap-2 text-neutral-500" aria-label="Breadcrumb">
          {crumbs.map((c) => (
            <span
              key={c.id}
              className="hidden items-center gap-2 whitespace-nowrap min-[700px]:flex"
            >
              <Link
                to={`/note/${c.id}`}
                className="hover:text-neutral-900"
                {...linkProps(`/note/${c.id}`)}
              >
                {c.title}
              </Link>
              <span>/</span>
            </span>
          ))}
          <span className="truncate font-medium text-neutral-900">
            {title.trim() || 'Untitled'}
          </span>
        </nav>
        <div className="flex shrink-0 items-center gap-3 text-neutral-500 min-[1100px]:gap-5">
          <span
            role="status"
            title={notice ? notice.text : STATUS_TEXT[status]}
            className={`flex items-center gap-1.5 ${
              notice?.error || status === 'error' ? 'text-red-600' : ''
            }`}
          >
            {notice ? (
              <span className="max-[699px]:hidden">{notice.text}</span>
            ) : (
              <>
                {status === 'saved' && <CheckIcon />}
                <span className="max-[699px]:hidden">{STATUS_TEXT[status]}</span>
              </>
            )}
          </span>
          <button
            aria-pressed={comments.open}
            title="Comments"
            className={`flex items-center gap-1.5 hover:text-neutral-900 ${comments.open ? 'text-neutral-900' : ''}`}
            onClick={() => comments.setOpen(!comments.open)}
          >
            <CommentIcon /> <span className="hidden min-[1100px]:inline">Comments</span>
            {comments.openCount > 0 && (
              <span className="rounded-full bg-yellow-100 px-1.5 text-xs font-medium text-yellow-800">
                {comments.openCount}
              </span>
            )}
          </button>
          <BookmarkButton
            id={note.id}
            className="hover:text-neutral-900"
            labelClassName="hidden min-[1100px]:inline"
          />
          <CopyLinkButton
            type="note"
            id={note.id}
            className="hover:text-neutral-900"
            labelClassName="hidden min-[1100px]:inline"
          />
          <button
            aria-label="Export"
            title="Export"
            className="flex items-center gap-1.5 hover:text-neutral-900"
            onClick={() => setExportOpen(true)}
          >
            <DownloadIcon /> <span className="hidden min-[1100px]:inline">Export</span>
          </button>
          <button
            aria-label="Move to trash"
            title="Move to trash"
            className="flex items-center gap-1.5 hover:text-neutral-900"
            onClick={() => void moveToTrash()}
          >
            <TrashIcon /> <span className="hidden min-[1100px]:inline">Move to trash</span>
          </button>
          <div className="relative" ref={menuRef}>
            <button
              aria-label="More actions"
              aria-expanded={menuOpen}
              className="px-1 hover:text-neutral-900"
              onClick={() => setMenuOpen((o) => !o)}
            >
              ···
            </button>
            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-8 w-60 rounded-lg border border-neutral-200 bg-white py-1.5 text-neutral-900 shadow-lg"
              >
                <button
                  role="menuitem"
                  className="flex w-full items-center gap-3 px-3.5 py-2 text-left hover:bg-neutral-100"
                  onClick={() => {
                    setMenuOpen(false)
                    setExportOpen(true)
                  }}
                >
                  <DownloadIcon className="text-neutral-600" /> Export…
                </button>
                <button
                  role="menuitem"
                  className="flex w-full items-center gap-3 px-3.5 py-2 text-left hover:bg-neutral-100"
                  onClick={() => void duplicateNote()}
                >
                  <FileIcon className="text-neutral-600" /> Duplicate
                </button>
                {/* the sandbox keeps its files in the browser: there is no folder to show */}
                {!isSandbox && (
                  <button
                    role="menuitem"
                    className="flex w-full items-center gap-3 px-3.5 py-2 text-left hover:bg-neutral-100"
                    onClick={() => void showInFolder()}
                  >
                    <FileIcon className="text-neutral-600" /> Show file in folder
                  </button>
                )}
                <div className="my-1 border-t border-neutral-100" />
                <button
                  role="menuitem"
                  className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-red-600 hover:bg-neutral-100"
                  onClick={() => void moveToTrash()}
                >
                  <TrashIcon /> Move to trash
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <article className="mx-auto w-full max-w-[880px] px-6 pb-48 pt-14 min-[900px]:px-24">
        <input
          ref={titleRef}
          value={title}
          readOnly={locked}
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
          className="mb-4 w-full bg-transparent font-display text-4xl min-[900px]:text-5xl outline-none placeholder:text-neutral-300"
        />
        {editor && <BubbleToolbar editor={editor} />}
        {editor && <LinkPopover editor={editor} />}
        {editor && <BlockMenu editor={editor} />}
        {editor && <DiagramPicker editor={editor} />}
        {editor && <BlockMarquee editor={editor} root={pageEl} />}
        <EditorContent editor={editor} />
      </article>
      {comments.open && <CommentsPanel api={comments} />}
      {exportOpen && (
        <ExportDialog
          title={title.trim() || 'Untitled'}
          options={
            hasChildPages && !isSandbox ? [...NOTE_EXPORT_OPTIONS, PDF_ZIP_OPTION] : undefined
          }
          onChoose={(format) => void runExport(format)}
          onClose={() => setExportOpen(false)}
        />
      )}
    </div>
  )
}
