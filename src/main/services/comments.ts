import type { CommentThread, NoteComment, NoteComments } from '../../shared/api'

/** Limits that keep a comments file a sensible size. Nobody meets them by hand. */
export const COMMENT_LIMITS = {
  threads: 500,
  commentsPerThread: 200,
  body: 10_000,
  quote: 2_000,
  context: 200,
  id: 64
} as const

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

function text(v: unknown, max: number, min = 0): string {
  if (typeof v !== 'string' || v.length < min || v.length > max)
    throw new Error('Invalid comment data')
  return v
}

function comment(v: unknown): NoteComment {
  if (!isRecord(v)) throw new Error('Invalid comment data')
  const body = text(v.body, COMMENT_LIMITS.body, 1)
  if (!body.trim()) throw new Error('Invalid comment data')
  const out: NoteComment = {
    id: text(v.id, COMMENT_LIMITS.id, 1),
    body,
    createdAt: text(v.createdAt, 40, 1)
  }
  if (v.editedAt !== undefined) out.editedAt = text(v.editedAt, 40, 1)
  return out
}

function thread(v: unknown): CommentThread {
  if (!isRecord(v) || !isRecord(v.anchor) || !Array.isArray(v.comments))
    throw new Error('Invalid comment data')
  if (typeof v.resolved !== 'boolean') throw new Error('Invalid comment data')
  if (v.comments.length < 1 || v.comments.length > COMMENT_LIMITS.commentsPerThread)
    throw new Error('Invalid comment data')
  return {
    id: text(v.id, COMMENT_LIMITS.id, 1),
    anchor: {
      quote: text(v.anchor.quote, COMMENT_LIMITS.quote, 1),
      prefix: text(v.anchor.prefix, COMMENT_LIMITS.context),
      suffix: text(v.anchor.suffix, COMMENT_LIMITS.context)
    },
    resolved: v.resolved,
    comments: v.comments.map(comment)
  }
}

/**
 * Checks comments data. `strict` throws on anything wrong (for data coming from the renderer);
 * otherwise a damaged thread is skipped, so a hand-edited file loses one thread, not all of them.
 * Threads with the same id keep the first.
 */
export function normalizeComments(value: unknown, strict: boolean): NoteComments {
  if (!isRecord(value) || !Array.isArray(value.threads)) {
    if (strict) throw new Error('Invalid comment data')
    return { threads: [] }
  }
  if (strict && value.threads.length > COMMENT_LIMITS.threads) throw new Error('Too many comments')
  const threads: CommentThread[] = []
  const seen = new Set<string>()
  for (const raw of value.threads.slice(0, COMMENT_LIMITS.threads)) {
    try {
      const t = thread(raw)
      if (seen.has(t.id)) {
        if (strict) throw new Error('Invalid comment data')
        continue
      }
      seen.add(t.id)
      threads.push(t)
    } catch (error) {
      if (strict) throw error
    }
  }
  return { threads }
}
