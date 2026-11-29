import { useState } from 'react'
import type { CommentThread, NoteComment } from '@shared/api'
import { relativeTime } from '../lib/relativeTime'
import type { CommentsApi } from './useComments'

/** Width of the panel. The page leaves this much room on the right while it is open. */
export const COMMENTS_PANEL_WIDTH = 340

const smallButton = 'rounded px-1.5 py-0.5 text-xs text-neutral-600 hover:bg-neutral-100'

/** A text box that sends on Ctrl or Cmd plus Enter, with a primary button. */
function Composer({
  placeholder,
  submitLabel,
  initial = '',
  autoFocus,
  onSubmit,
  onCancel
}: {
  placeholder: string
  submitLabel: string
  initial?: string
  autoFocus?: boolean
  onSubmit: (body: string) => void
  onCancel?: () => void
}): React.JSX.Element {
  const [body, setBody] = useState(initial)
  const send = (): void => {
    if (!body.trim()) return
    onSubmit(body)
    setBody('')
  }
  return (
    <div>
      <textarea
        value={body}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-label={placeholder}
        rows={2}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            send()
          } else if (e.key === 'Escape' && onCancel) onCancel()
        }}
        className="w-full resize-y rounded-md border border-neutral-300 px-2.5 py-1.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
      />
      <div className="mt-1.5 flex items-center justify-end gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} className={smallButton}>
            Cancel
          </button>
        )}
        <button
          type="button"
          disabled={!body.trim()}
          onClick={send}
          className="rounded-md bg-neutral-900 px-3 py-1 text-sm font-medium text-white disabled:opacity-40"
        >
          {submitLabel}
        </button>
      </div>
    </div>
  )
}

function CommentRow({
  comment,
  onEdit,
  onRemove
}: {
  comment: NoteComment
  onEdit: (body: string) => void
  onRemove: () => void
}): React.JSX.Element {
  const [editing, setEditing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  return (
    <div className="py-1.5">
      <div className="flex items-baseline justify-between gap-2 text-xs text-neutral-500">
        <span>
          {relativeTime(comment.createdAt)}
          {comment.editedAt && ' · edited'}
        </span>
        {!editing && (
          <span className="flex gap-0.5">
            <button type="button" className={smallButton} onClick={() => setEditing(true)}>
              Edit
            </button>
            {confirming ? (
              <button
                type="button"
                className={`${smallButton} text-red-600`}
                onClick={onRemove}
                onBlur={() => setConfirming(false)}
                autoFocus
              >
                Confirm delete
              </button>
            ) : (
              <button type="button" className={smallButton} onClick={() => setConfirming(true)}>
                Delete
              </button>
            )}
          </span>
        )}
      </div>
      {editing ? (
        <Composer
          placeholder="Edit comment"
          submitLabel="Save"
          initial={comment.body}
          autoFocus
          onSubmit={(body) => {
            onEdit(body)
            setEditing(false)
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <p className="mt-0.5 text-sm whitespace-pre-wrap text-neutral-900">{comment.body}</p>
      )}
    </div>
  )
}

function ThreadCard({
  thread,
  api,
  lost
}: {
  thread: CommentThread
  api: CommentsApi
  lost: boolean
}): React.JSX.Element {
  const [confirming, setConfirming] = useState(false)
  const active = api.activeId === thread.id
  return (
    <li
      className={`rounded-lg border bg-white p-3 ${active ? 'border-yellow-400 ring-2 ring-yellow-100' : 'border-neutral-200'}`}
    >
      <button
        type="button"
        onClick={() => !thread.resolved && !lost && api.focus(thread.id)}
        title={lost ? 'The commented text is no longer in the note' : 'Show in the note'}
        className="mb-1 block w-full border-l-2 border-yellow-400 pl-2 text-left text-xs text-neutral-500"
      >
        <span className="line-clamp-2">{thread.anchor.quote}</span>
      </button>
      <div className="divide-y divide-neutral-100">
        {thread.comments.map((c) => (
          <CommentRow
            key={c.id}
            comment={c}
            onEdit={(body) => api.edit(thread.id, c.id, body)}
            onRemove={() => api.removeOne(thread.id, c.id)}
          />
        ))}
      </div>
      {!thread.resolved && (
        <div className="mt-2">
          <Composer
            placeholder="Reply"
            submitLabel="Reply"
            onSubmit={(body) => api.reply(thread.id, body)}
          />
        </div>
      )}
      <div className="mt-2 flex items-center justify-between border-t border-neutral-100 pt-2">
        <button
          type="button"
          className={smallButton}
          onClick={() => api.setResolved(thread.id, !thread.resolved)}
        >
          {thread.resolved ? 'Reopen' : 'Resolve'}
        </button>
        {confirming ? (
          <button
            type="button"
            autoFocus
            className={`${smallButton} text-red-600`}
            onClick={() => api.deleteThread(thread.id)}
            onBlur={() => setConfirming(false)}
          >
            Confirm delete thread
          </button>
        ) : (
          <button type="button" className={smallButton} onClick={() => setConfirming(true)}>
            Delete thread
          </button>
        )}
      </div>
    </li>
  )
}

function Group({
  label,
  threads,
  api,
  lost
}: {
  label: string
  threads: CommentThread[]
  api: CommentsApi
  lost?: boolean
}): React.JSX.Element | null {
  if (threads.length === 0) return null
  return (
    <section className="mt-4">
      <h3 className="mb-2 text-xs font-semibold tracking-wide text-neutral-500 uppercase">
        {label} · {threads.length}
      </h3>
      <ul className="space-y-3">
        {threads.map((t) => (
          <ThreadCard key={t.id} thread={t} api={api} lost={!!lost || api.orphaned.has(t.id)} />
        ))}
      </ul>
    </section>
  )
}

/**
 * The comments of the open note, on the right. A new comment starts from the selected text (the
 * toolbar's Comment button). Threads are grouped as open, lost (their text is gone from the note)
 * and resolved.
 */
export function CommentsPanel({ api }: { api: CommentsApi }): React.JSX.Element {
  const open = api.threads.filter((t) => !t.resolved && !api.orphaned.has(t.id))
  const lost = api.threads.filter((t) => !t.resolved && api.orphaned.has(t.id))
  const resolved = api.threads.filter((t) => t.resolved)
  const empty = api.threads.length === 0 && !api.draft

  return (
    <aside
      aria-label="Comments"
      style={{ width: COMMENTS_PANEL_WIDTH }}
      className="fixed top-12 right-0 bottom-0 z-20 overflow-y-auto border-l border-neutral-200 bg-neutral-50 p-4"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-neutral-900">Comments</h2>
        <button
          type="button"
          aria-label="Close comments"
          onClick={() => api.setOpen(false)}
          className="rounded px-1.5 text-neutral-500 hover:bg-neutral-200"
        >
          ✕
        </button>
      </div>

      {api.error && (
        <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
          {api.error}
        </p>
      )}

      {api.draft && (
        <section className="mt-4 rounded-lg border border-yellow-400 bg-white p-3">
          <div className="mb-2 border-l-2 border-yellow-400 pl-2 text-xs text-neutral-500">
            <span className="line-clamp-3">{api.draft.anchor.quote}</span>
          </div>
          <Composer
            placeholder="Add a comment"
            submitLabel="Comment"
            autoFocus
            onSubmit={api.addThread}
            onCancel={api.cancelDraft}
          />
        </section>
      )}

      {empty && (
        <p className="mt-6 text-sm text-neutral-500">
          No comments yet. Select some text and choose Comment in the toolbar.
        </p>
      )}

      <Group label="Open" threads={open} api={api} />
      <Group label="Text not found" threads={lost} api={api} lost />
      <Group label="Resolved" threads={resolved} api={api} />
    </aside>
  )
}
