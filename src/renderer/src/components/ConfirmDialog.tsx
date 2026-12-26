import { useEffect, useId, useRef } from 'react'
import { TrashIcon } from './Icons'

interface Props {
  title: string
  children: React.ReactNode
  confirmLabel: string
  cancelLabel?: string
  /** Red confirm button and trash icon, for irreversible actions. */
  destructive?: boolean
  busy?: boolean
  /** For content that needs room, such as two versions of a text. */
  wide?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/**
 * Modal confirmation. Focus starts on Cancel so Enter never confirms by accident, Tab stays inside
 * the dialog, Escape or a click on the backdrop cancels, and focus returns to where it was.
 */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  wide = false,
  onConfirm,
  onCancel
}: Props): React.JSX.Element {
  const titleId = useId()
  const bodyId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    cancelButton.current?.focus()
    return () => previous?.focus?.()
  }, [])

  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      if (!busy) onCancel()
      return
    }
    if (event.key !== 'Tab') return
    const buttons = panel.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
    if (!buttons || buttons.length === 0) return
    const first = buttons[0]
    const last = buttons[buttons.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel()
      }}
      onKeyDown={onKeyDown}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className={`${wide ? 'w-[820px]' : 'w-[440px]'} max-w-[calc(100vw-2rem)] rounded-2xl bg-white p-6 shadow-2xl`}
      >
        {destructive && (
          <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-red-50 text-red-600">
            <TrashIcon />
          </div>
        )}
        <h2 id={titleId} className="text-lg font-semibold text-neutral-900">
          {title}
        </h2>
        <div id={bodyId} className="mt-2 text-sm leading-relaxed text-neutral-600">
          {children}
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button
            ref={cancelButton}
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-md border border-neutral-300 bg-white px-4 py-2 text-sm text-neutral-800 hover:bg-neutral-50 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-60 ${
              destructive ? 'bg-red-700 hover:bg-red-800' : 'bg-neutral-900 hover:bg-neutral-700'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
