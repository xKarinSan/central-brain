import { useState } from 'react'
import { DESKTOP_APP_URL, getSandboxControls } from '../lib/sandbox'
import { useOpenFeedback } from '../hooks/useOpenFeedback'
import { ConfirmDialog } from './ConfirmDialog'

const DISMISSED_KEY = 'central-brain.sandboxBannerDismissed'

function loadDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === 'true'
  } catch {
    return false
  }
}

const linkButton =
  'rounded-md px-2 py-1 text-xs font-medium text-neutral-700 underline-offset-2 hover:bg-neutral-200/70 hover:text-neutral-900 hover:underline'

/** Reset sandbox, with a confirmation: it deletes everything the visitor made. */
export function ResetSandboxButton({
  className = linkButton
}: {
  className?: string
}): React.JSX.Element {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const reset = async (): Promise<void> => {
    setBusy(true)
    try {
      await getSandboxControls()?.reset()
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button type="button" onClick={() => setAsking(true)} className={className}>
        Reset sandbox
      </button>
      {asking && (
        <ConfirmDialog
          title="Reset the sandbox?"
          confirmLabel="Reset sandbox"
          destructive
          busy={busy}
          onConfirm={() => void reset()}
          onCancel={() => setAsking(false)}
        >
          Everything you made here is deleted from this browser, and the sample notes and diagram
          come back. This cannot be undone.
        </ConfirmDialog>
      )}
    </>
  )
}

/**
 * A slim strip across the top of the sandbox: what this is, where the work is saved, and the
 * three things a visitor may want to do next. It can be dismissed; the feedback button stays in
 * the sidebar.
 */
export function SandboxBanner(): React.JSX.Element | null {
  const [dismissed, setDismissed] = useState(loadDismissed)
  const openFeedback = useOpenFeedback()
  const controls = getSandboxControls()
  if (dismissed) return null

  const dismiss = (): void => {
    setDismissed(true)
    try {
      window.localStorage.setItem(DISMISSED_KEY, 'true')
    } catch {
      // not remembered; it comes back next visit
    }
  }

  return (
    <div
      role="region"
      aria-label="About this sandbox"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-neutral-200 bg-neutral-100 px-4 py-1.5 text-xs text-neutral-700"
    >
      <span className="min-w-0 flex-1">
        <strong className="font-semibold text-neutral-900">
          You’re trying Central Brain in your browser.
        </strong>{' '}
        {controls?.storage === 'memory'
          ? 'Your browser is blocking storage, so your work is lost when you close this tab.'
          : 'Your work is saved in this browser only.'}
      </span>
      <button type="button" onClick={openFeedback} className={linkButton}>
        Send feedback
      </button>
      <ResetSandboxButton />
      <a href={DESKTOP_APP_URL} target="_blank" rel="noopener noreferrer" className={linkButton}>
        Get the desktop app
      </a>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        title="Dismiss"
        className="rounded-md px-1.5 py-0.5 text-sm leading-none text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-900"
      >
        ×
      </button>
    </div>
  )
}

/** The feedback button that stays in the sidebar once the banner is dismissed. */
export function SidebarFeedbackButton(): React.JSX.Element {
  const openFeedback = useOpenFeedback()
  return (
    <button
      type="button"
      onClick={openFeedback}
      className="mx-2 mb-2 rounded-md border border-neutral-200 px-2 py-1.5 text-left text-xs text-neutral-600 hover:bg-neutral-200/60 hover:text-neutral-900"
    >
      Send feedback
    </button>
  )
}
