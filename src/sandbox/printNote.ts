const READY_TIMEOUT_MS = 20_000
const PRINT_TIMEOUT_MS = 10 * 60_000
const POLL_MS = 100

/**
 * PDF export in the browser. The app prints the read-only `/print/<id>` page in a hidden window
 * (src/main/ipc/pdf.ts); here the same page loads in a hidden frame, and once it sets
 * `data-print-ready` (images, diagrams and link cards drawn) the browser's print dialog opens on
 * it. The visitor saves the PDF from there. Resolves when the dialog closes.
 */
export function printNote(noteId: string): Promise<void> {
  return printRoute(`/print/${encodeURIComponent(noteId)}`)
}

/** The same for a project's diagrams: one page each, in one print job. */
export function printProject(projectId: string, includeChildren: boolean): Promise<void> {
  return printRoute(
    `/print-project/${encodeURIComponent(projectId)}/${includeChildren ? 'all' : 'own'}`
  )
}

async function printRoute(route: string): Promise<void> {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  // Off-screen, not display:none: a frame that is not drawn prints nothing in some browsers.
  Object.assign(frame.style, {
    position: 'fixed',
    left: '-10000px',
    top: '0',
    width: '900px',
    height: '1200px',
    border: '0',
    opacity: '0',
    pointerEvents: 'none'
  })
  frame.src = `${location.href.split('#')[0]}#${route}`
  document.body.append(frame)

  try {
    const deadline = Date.now() + READY_TIMEOUT_MS
    // Print what there is after the timeout, as the app does.
    while (Date.now() < deadline && frame.contentDocument?.body?.dataset.printReady !== '1') {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS))
    }
    const win = frame.contentWindow
    if (!win) throw new Error('Could not prepare the page for printing')
    await new Promise<void>((resolve) => {
      const finish = (): void => {
        clearTimeout(giveUp)
        win.removeEventListener('afterprint', finish)
        resolve()
      }
      const giveUp = setTimeout(finish, PRINT_TIMEOUT_MS)
      win.addEventListener('afterprint', finish)
      win.focus()
      win.print()
    })
  } finally {
    frame.remove()
  }
}
