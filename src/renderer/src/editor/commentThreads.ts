import type { CommentAnchor, CommentThread, NoteComment } from '@shared/api'

/**
 * The changes the comments panel makes to a note's threads. Each returns a new list and leaves the
 * old one alone; one that would change nothing (an empty body, an unknown id) returns the same list,
 * so callers can tell by identity that there is nothing to save.
 */

const clean = (body: string): string => body.trim()

export function createThread(
  ids: { thread: string; comment: string },
  anchor: CommentAnchor,
  body: string,
  now: string
): CommentThread {
  return {
    id: ids.thread,
    anchor,
    resolved: false,
    comments: [{ id: ids.comment, body: clean(body), createdAt: now }]
  }
}

const mapThread = (
  threads: CommentThread[],
  id: string,
  change: (thread: CommentThread) => CommentThread
): CommentThread[] => {
  if (!threads.some((t) => t.id === id)) return threads
  return threads.map((t) => (t.id === id ? change(t) : t))
}

export function addComment(
  threads: CommentThread[],
  threadId: string,
  comment: NoteComment
): CommentThread[] {
  const body = clean(comment.body)
  if (!body) return threads
  return mapThread(threads, threadId, (t) => ({
    ...t,
    comments: [...t.comments, { ...comment, body }]
  }))
}

export function editComment(
  threads: CommentThread[],
  threadId: string,
  commentId: string,
  body: string,
  now: string
): CommentThread[] {
  const text = clean(body)
  const thread = threads.find((t) => t.id === threadId)
  const current = thread?.comments.find((c) => c.id === commentId)
  if (!text || !current || current.body === text) return threads
  return mapThread(threads, threadId, (t) => ({
    ...t,
    comments: t.comments.map((c) => (c.id === commentId ? { ...c, body: text, editedAt: now } : c))
  }))
}

/** Removes a comment. Removing the last one removes the thread. */
export function removeComment(
  threads: CommentThread[],
  threadId: string,
  commentId: string
): CommentThread[] {
  const thread = threads.find((t) => t.id === threadId)
  if (!thread?.comments.some((c) => c.id === commentId)) return threads
  if (thread.comments.length === 1) return removeThread(threads, threadId)
  return mapThread(threads, threadId, (t) => ({
    ...t,
    comments: t.comments.filter((c) => c.id !== commentId)
  }))
}

export function setThreadResolved(
  threads: CommentThread[],
  threadId: string,
  resolved: boolean
): CommentThread[] {
  const thread = threads.find((t) => t.id === threadId)
  if (!thread || thread.resolved === resolved) return threads
  return mapThread(threads, threadId, (t) => ({ ...t, resolved }))
}

export function removeThread(threads: CommentThread[], threadId: string): CommentThread[] {
  return threads.some((t) => t.id === threadId) ? threads.filter((t) => t.id !== threadId) : threads
}

/** Threads still waiting for an answer. */
export const openCount = (threads: CommentThread[]): number =>
  threads.filter((t) => !t.resolved).length
