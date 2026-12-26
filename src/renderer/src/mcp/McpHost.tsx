import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { McpConfirm, McpEvent } from '@shared/mcp'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { activeTab, useTabsStore } from '../store/tabsStore'
import { holdNotes, releaseNotes } from './holds'

interface Pending {
  requestId: string
  confirm: McpConfirm
}

/** Answers what the MCP server asks of the page, and shows its confirmations one at a time. */
export function McpHost(): React.JSX.Element | null {
  const navigate = useNavigate()
  const [queue, setQueue] = useState<Pending[]>([])

  useEffect(
    () =>
      window.api.mcp.onEvent((event: McpEvent) => {
        switch (event.type) {
          case 'confirm':
            setQueue((q) => [...q, { requestId: event.requestId, confirm: event.confirm }])
            break
          case 'confirm-cancel':
            setQueue((q) => q.filter((p) => p.requestId !== event.requestId))
            break
          case 'hold':
            void holdNotes(event.noteIds)
              .catch(() => false)
              .then((ok) => window.api.mcp.reply(event.requestId, ok))
            break
          case 'release':
            releaseNotes(event.noteIds, event.changed)
            break
          case 'trashed': {
            const gone = event.items.map(({ id, kind }) => `/${kind}/${id}`)
            for (const path of gone) useTabsStore.getState().closeFor(path)
            // closeFor leaves the tab being looked at, so that one goes home.
            if (gone.includes(activeTab(useTabsStore.getState()).path)) navigate('/')
          }
        }
      }),
    [navigate]
  )

  const current = queue[0]
  if (!current) return null
  const answer = (ok: boolean): void => {
    setQueue((q) => q.filter((p) => p.requestId !== current.requestId))
    void window.api.mcp.reply(current.requestId, ok)
  }
  return <McpConfirmDialog key={current.requestId} confirm={current.confirm} onAnswer={answer} />
}

function McpConfirmDialog({
  confirm,
  onAnswer
}: {
  confirm: McpConfirm
  onAnswer: (ok: boolean) => void
}): React.JSX.Element {
  const update = confirm.action === 'update'
  return (
    <ConfirmDialog
      title={
        update
          ? `Let Claude replace “${confirm.title || 'Untitled'}”?`
          : `Let Claude move “${confirm.title || 'Untitled'}” to the trash?`
      }
      confirmLabel={update ? 'Replace' : 'Move to trash'}
      destructive={!update}
      wide={update}
      onConfirm={() => onAnswer(true)}
      onCancel={() => onAnswer(false)}
    >
      {confirm.action === 'update' ? (
        <>
          {confirm.nextTitle !== confirm.title && (
            <p className="mb-2">
              New title: <strong>{confirm.nextTitle}</strong>
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Version label="Now" text={confirm.before} />
            <Version label="After" text={confirm.after} />
          </div>
        </>
      ) : (
        <>
          <p>
            This {confirm.kind} can be restored from the trash.
            {confirm.also.length > 0 && ` These ${confirm.also.length} go with it:`}
          </p>
          {confirm.also.length > 0 && (
            <ul className="mt-2 max-h-40 list-disc overflow-y-auto pl-5">
              {confirm.also.map((title, i) => (
                <li key={i}>{title || 'Untitled'}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </ConfirmDialog>
  )
}

function Version({ label, text }: { label: string; text: string }): React.JSX.Element {
  return (
    <section className="min-w-0">
      <h3 className="mb-1 text-xs font-medium text-neutral-500">{label}</h3>
      <pre
        tabIndex={0}
        aria-label={label}
        className="h-72 overflow-auto whitespace-pre-wrap break-words rounded-md border border-neutral-200 bg-neutral-50 p-2 text-xs"
      >
        {text || '(empty)'}
      </pre>
    </section>
  )
}
