import type { Editor } from '@tiptap/core'
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { CommentAnchor, CommentThread } from '@shared/api'
import { captureAnchor, indexText, locateAnchor, MAX_QUOTE } from './commentAnchors'
import {
  addComment,
  createThread,
  editComment,
  openCount,
  removeComment,
  removeThread,
  setThreadResolved
} from './commentThreads'
import {
  addCommentRange,
  COMMENT_CLICK_EVENT,
  DRAFT_ID,
  getCommentRanges,
  removeCommentRange,
  renameCommentRange,
  setActiveComment,
  setCommentRanges
} from './Comments'

/** Sent on window by the bubble toolbar's Comment button. */
export const COMMENT_START_EVENT = 'cb-comment-start'

/** How long after the last edit the stored text of each comment is brought up to date. */
const REFRESH_MS = 1500

export interface CommentDraft {
  anchor: CommentAnchor
}

export interface CommentsApi {
  threads: CommentThread[]
  /** Open threads whose text can no longer be found in the note. */
  orphaned: ReadonlySet<string>
  /** Threads still open. */
  openCount: number
  open: boolean
  setOpen: (open: boolean) => void
  activeId: string | null
  /** The text a new comment is being written on, before its first comment is saved. */
  draft: CommentDraft | null
  error: string | null
  startDraft: () => void
  cancelDraft: () => void
  addThread: (body: string) => void
  reply: (threadId: string, body: string) => void
  edit: (threadId: string, commentId: string, body: string) => void
  removeOne: (threadId: string, commentId: string) => void
  setResolved: (threadId: string, resolved: boolean) => void
  deleteThread: (threadId: string) => void
  focus: (threadId: string) => void
}

/** The open threads, with where their text is now, from the editor. */
function applyRanges(editor: Editor, threads: CommentThread[]): void {
  const index = indexText(editor.state.doc)
  setCommentRanges(
    editor,
    threads.flatMap((t) => {
      if (t.resolved) return []
      const at = locateAnchor(editor.state.doc, t.anchor, index)
      return at ? [{ id: t.id, ...at }] : []
    })
  )
}

/**
 * Brings each open thread's stored text up to date with the note, so it is still found after the
 * text around it changed. Returns the same list when nothing differs.
 */
function refreshAnchors(editor: Editor, threads: CommentThread[]): CommentThread[] {
  const live = new Map(getCommentRanges(editor).map((r) => [r.id, r]))
  let changed = false
  const next = threads.map((t) => {
    const range = t.resolved ? undefined : live.get(t.id)
    if (!range) return t
    const a = captureAnchor(editor.state.doc, range.from, range.to)
    if (
      !a ||
      (a.quote === t.anchor.quote && a.prefix === t.anchor.prefix && a.suffix === t.anchor.suffix)
    )
      return t
    changed = true
    return { ...t, anchor: a }
  })
  return changed ? next : threads
}

/**
 * A note's comments: loads and saves `comments.json`, keeps the highlights in the editor in step,
 * and offers the changes the panel makes. Comments are saved at once; the stored text of each is
 * refreshed shortly after the note is edited.
 */
export function useComments(editor: Editor | null, noteId: string): CommentsApi {
  const [threads, setThreads] = useState<CommentThread[]>([])
  const [open, setOpenState] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [draft, setDraft] = useState<CommentDraft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  const threadsRef = useRef<CommentThread[]>([])

  const persist = useCallback(
    (next: CommentThread[]): void => {
      threadsRef.current = next
      setThreads(next)
      setError(null)
      window.api.note
        .saveComments(noteId, { threads: next })
        .catch(() => setError('Could not save comments'))
    },
    [noteId]
  )

  // Load the saved comments and find their text.
  useEffect(() => {
    if (!editor) return
    let live = true
    window.api.note
      .readComments(noteId)
      .then((saved) => {
        if (!live || editor.isDestroyed) return
        threadsRef.current = saved.threads
        setThreads(saved.threads)
        applyRanges(editor, saved.threads)
      })
      .catch(() => live && setError('Could not load comments'))
    return () => {
      live = false
    }
  }, [editor, noteId])

  // Show a thread as lost as soon as its text is deleted, not only after a reload.
  useEffect(() => {
    if (!editor) return
    let last = ''
    const onTransaction = (): void => {
      const ids = getCommentRanges(editor)
        .map((r) => r.id)
        .join(',')
      if (ids === last) return
      last = ids
      rerender()
    }
    editor.on('transaction', onTransaction)
    return () => {
      editor.off('transaction', onTransaction)
    }
  }, [editor])

  // After edits, keep what is stored about each comment's text current.
  useEffect(() => {
    if (!editor) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const flush = (): void => {
      timer = undefined
      if (editor.isDestroyed) return
      const next = refreshAnchors(editor, threadsRef.current)
      if (next !== threadsRef.current) persist(next)
    }
    const onUpdate = (): void => {
      clearTimeout(timer)
      timer = setTimeout(flush, REFRESH_MS)
    }
    editor.on('update', onUpdate)
    return () => {
      editor.off('update', onUpdate)
      if (timer !== undefined) {
        clearTimeout(timer)
        flush() // leaving the note straight after an edit
      }
    }
  }, [editor, persist])

  const setOpen = useCallback(
    (value: boolean): void => {
      setOpenState(value)
      if (value || !editor) return
      // Closing the panel drops a comment that was never written, and the highlight on the page.
      removeCommentRange(editor, DRAFT_ID)
      setDraft(null)
      setActiveId(null)
      setActiveComment(editor, null)
    },
    [editor]
  )

  const startDraft = useCallback((): void => {
    if (!editor) return
    const { from, to, empty } = editor.state.selection
    setOpenState(true)
    if (empty) return
    const anchor = captureAnchor(editor.state.doc, from, to)
    if (!anchor) {
      setError(`Select some text, up to ${MAX_QUOTE} characters, to comment on.`)
      return
    }
    setError(null)
    addCommentRange(editor, { id: DRAFT_ID, from, to })
    setDraft({ anchor })
  }, [editor])

  const cancelDraft = useCallback((): void => {
    if (editor) removeCommentRange(editor, DRAFT_ID)
    setDraft(null)
  }, [editor])

  const focus = useCallback(
    (id: string): void => {
      if (!editor) return
      setActiveId(id)
      setActiveComment(editor, id)
      const range = getCommentRanges(editor).find((r) => r.id === id)
      if (!range) return
      const { node } = editor.view.domAtPos(range.from)
      const element = node.nodeType === 1 ? (node as Element) : node.parentElement
      element?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    },
    [editor]
  )

  const addThread = useCallback(
    (body: string): void => {
      if (!editor || !draft || !body.trim()) return
      const id = crypto.randomUUID()
      renameCommentRange(editor, DRAFT_ID, id)
      const thread = createThread(
        { thread: id, comment: crypto.randomUUID() },
        draft.anchor,
        body,
        new Date().toISOString()
      )
      persist(refreshAnchors(editor, [...threadsRef.current, thread]))
      setDraft(null)
      setActiveId(id)
      setActiveComment(editor, id)
    },
    [editor, draft, persist]
  )

  const reply = useCallback(
    (threadId: string, body: string): void => {
      const next = addComment(threadsRef.current, threadId, {
        id: crypto.randomUUID(),
        body,
        createdAt: new Date().toISOString()
      })
      if (next !== threadsRef.current) persist(next)
    },
    [persist]
  )

  const edit = useCallback(
    (threadId: string, commentId: string, body: string): void => {
      const next = editComment(
        threadsRef.current,
        threadId,
        commentId,
        body,
        new Date().toISOString()
      )
      if (next !== threadsRef.current) persist(next)
    },
    [persist]
  )

  const removeOne = useCallback(
    (threadId: string, commentId: string): void => {
      const next = removeComment(threadsRef.current, threadId, commentId)
      if (next === threadsRef.current) return
      if (editor && !next.some((t) => t.id === threadId)) removeCommentRange(editor, threadId)
      persist(next)
    },
    [editor, persist]
  )

  const deleteThread = useCallback(
    (threadId: string): void => {
      const next = removeThread(threadsRef.current, threadId)
      if (next === threadsRef.current) return
      if (editor) removeCommentRange(editor, threadId)
      persist(next)
    },
    [editor, persist]
  )

  const setResolved = useCallback(
    (threadId: string, resolved: boolean): void => {
      if (!editor) return
      // Store the text as it is now before the highlight goes, so reopening finds it again.
      const fresh = refreshAnchors(editor, threadsRef.current)
      const next = setThreadResolved(fresh, threadId, resolved)
      if (next === threadsRef.current) return
      if (resolved) {
        removeCommentRange(editor, threadId)
        setActiveId((current) => (current === threadId ? null : current))
        setActiveComment(editor, null)
      } else {
        const anchor = next.find((t) => t.id === threadId)?.anchor
        const at = anchor && locateAnchor(editor.state.doc, anchor)
        if (at) addCommentRange(editor, { id: threadId, ...at })
      }
      persist(next)
    },
    [editor, persist]
  )

  // The toolbar's Comment button, and a click on commented text.
  const startRef = useRef(startDraft)
  const focusRef = useRef(focus)
  useEffect(() => {
    startRef.current = startDraft
    focusRef.current = focus
  })
  useEffect(() => {
    const onStart = (): void => startRef.current()
    const onClick = (e: Event): void => {
      setOpenState(true)
      focusRef.current((e as CustomEvent<{ id: string }>).detail.id)
    }
    window.addEventListener(COMMENT_START_EVENT, onStart)
    window.addEventListener(COMMENT_CLICK_EVENT, onClick)
    return () => {
      window.removeEventListener(COMMENT_START_EVENT, onStart)
      window.removeEventListener(COMMENT_CLICK_EVENT, onClick)
    }
  }, [])

  const live = new Set(editor ? getCommentRanges(editor).map((r) => r.id) : [])
  const orphaned = new Set(threads.filter((t) => !t.resolved && !live.has(t.id)).map((t) => t.id))

  return {
    threads,
    orphaned,
    openCount: openCount(threads),
    open,
    setOpen,
    activeId,
    draft,
    error,
    startDraft,
    cancelDraft,
    addThread,
    reply,
    edit,
    removeOne,
    setResolved,
    deleteThread,
    focus
  }
}
