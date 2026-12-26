import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { McpStatus } from '@shared/mcp'

/** Turns the MCP server on and off and shows how to connect Claude to it (plan 13). */
export function McpSettingsDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const [status, setStatus] = useState<McpStatus | null>(null)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    void window.api.mcp.status().then(setStatus)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const command = status
    ? `claude mcp add --transport http central-brain ${status.url} --header "Authorization: Bearer ${status.token}"`
    : ''

  const copy = async (label: string, text: string): Promise<void> => {
    await navigator.clipboard.writeText(text)
    setCopied(label)
  }

  const button = 'rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100'

  return createPortal(
    <div
      className="fixed inset-0 z-40 flex items-start justify-center bg-black/20 pt-[12vh]"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-label="Claude connection"
        className="w-[560px] max-w-[calc(100vw-2rem)] rounded-xl border border-neutral-200 bg-white p-5 text-sm text-neutral-900 shadow-xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 className="text-base font-semibold">Claude connection</h2>
        <p className="mt-1 text-neutral-600">
          Lets your own Claude read and write this vault while the app is open. Central Brain never
          signs in to Claude, but what Claude reads is sent to Anthropic. You approve every delete
          and every replaced note.
        </p>
        <label className="mt-4 flex items-center gap-2 font-medium">
          <input
            type="checkbox"
            autoFocus
            checked={status?.enabled ?? false}
            disabled={!status}
            onChange={(e) => void window.api.mcp.setEnabled(e.target.checked).then(setStatus)}
          />
          Run the MCP server
        </label>
        {status?.error && <p className="mt-2 text-red-600">{status.error}</p>}
        {status?.running && (
          <>
            <p className="mt-4 text-neutral-600">
              Running at <code>{status.url}</code>. Add it to Claude Code with this command, which
              holds your token, so do not share it:
            </p>
            <pre className="mt-2 whitespace-pre-wrap break-all rounded-md bg-neutral-100 p-3 text-xs">
              {command.replace(status.token, '••••••••')}
            </pre>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={button} onClick={() => void copy('command', command)}>
                {copied === 'command' ? 'Copied' : 'Copy command'}
              </button>
              <button className={button} onClick={() => void copy('token', status.token)}>
                {copied === 'token' ? 'Copied' : 'Copy token'}
              </button>
              <button
                className={button}
                title="Clients set up with the old token stop working"
                onClick={() => {
                  setCopied('')
                  void window.api.mcp.newToken().then(setStatus)
                }}
              >
                New token
              </button>
            </div>
          </>
        )}
        <div className="mt-5 flex justify-end">
          <button className={button} onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
