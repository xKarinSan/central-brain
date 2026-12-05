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
export function renderNotePdf(noteId: string): Promise<Buffer> {
  return renderPdf(`/print/${encodeURIComponent(noteId)}`)
}

/**
 * Renders the diagrams of a project to one PDF, a page each (the /print-project page). With
 * `includeChildren` the diagrams of its sub-projects follow.
 */
export function renderProjectPdf(projectId: string, includeChildren: boolean): Promise<Buffer> {
  // The page size comes from the page's CSS, so each diagram can have a portrait or landscape page.
  return renderPdf(
    `/print-project/${encodeURIComponent(projectId)}/${includeChildren ? 'all' : 'own'}`,
    true
  )
}

/**
 * Opens a print route in a hidden window and prints it once the page says it has finished. With
 * `cssPageSize` the page's own `@page` rules choose each page's size and margins.
 */
async function renderPdf(route: string, cssPageSize = false): Promise<Buffer> {
  const window = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    // A hidden window is a background page, where timers are held back to about one a second and
    // drawing can pause. That slows the page's own wait for its images, so this window opts out.
    webPreferences: { ...appWebPreferences(), backgroundThrottling: false }
  })
  const started = Date.now()
  try {
    await loadRenderer(window, route)
    const loaded = Date.now()
    await waitUntilReady(window)
    const ready = Date.now()
    // With the page size from the CSS (@page), the CSS also sets the margins.
    const margin = cssPageSize ? 0 : MARGIN
    const data = await window.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      preferCSSPageSize: cssPageSize,
      margins: { top: margin, bottom: margin, left: margin, right: margin }
    })
    if (process.env['CB_DEBUG_PDF']) {
      const page = await window.webContents
        .executeJavaScript('document.body.dataset.printTimings ?? ""')
        .catch(() => '')
      console.log(
        `[pdf] ${route}: load ${loaded - started} ms, page ready ${ready - loaded} ms, ` +
          `print ${Date.now() - ready} ms, ${data.length} bytes, page timings ${page}`
      )
    }
    return data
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
