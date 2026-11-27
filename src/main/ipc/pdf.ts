import { BrowserWindow } from 'electron'
import { appWebPreferences, loadRenderer } from '../window'

const READY_TIMEOUT_MS = 20_000
const POLL_MS = 100

/** Page margins in inches. */
const MARGIN = 0.6

/**
 * Renders a note to PDF. A hidden window opens the read-only /print/<id> page, which draws the
 * note with the same editor and styles as the screen. Once that page says it has finished loading
 * images, diagrams and link cards, `printToPDF` turns it into pages.
 */
export async function renderNotePdf(noteId: string): Promise<Buffer> {
  const window = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    webPreferences: appWebPreferences()
  })
  try {
    await loadRenderer(window, `/print/${encodeURIComponent(noteId)}`)
    await waitUntilReady(window)
    return await window.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN }
    })
  } finally {
    if (!window.isDestroyed()) window.destroy()
  }
}

/** Waits for the print page to set `data-print-ready`. Prints what there is after a timeout. */
async function waitUntilReady(window: BrowserWindow): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS
  while (Date.now() < deadline && !window.isDestroyed()) {
    const ready = await window.webContents
      .executeJavaScript(`document.body.dataset.printReady === '1'`)
      .catch(() => false)
    if (ready) return
    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
  }
}
