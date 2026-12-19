import {
  app,
  BrowserWindow,
  ipcMain,
  session,
  shell,
  webContents,
  type WebContents
} from 'electron'
import {
  IpcChannels,
  type BrowserCapture,
  type BrowserHandoff,
  type BrowserHandoffDone,
  type BrowserShortcut,
  type PickResult
} from '../../shared/api'
import { toElectronCookie } from '../browser/handoff'
import { startHandoffServer, type HandoffServer } from '../browser/handoffServer'
import { downloadImage, mapLimit } from '../browser/images'
import { pageScriptSource, type PageOp } from '../browser/pageScript'
import { checkExtract, checkPickOp, checkPickResult } from '../browser/validate'
import type { ClipService } from '../services/ClipService'

/** The browser tabs' own session: in memory only, so no history, cookies or logins outlive the app. */
export const BROWSER_PARTITION = 'cb-browser'
/** The isolated world the page script runs in, apart from the page's own scripts. */
const WORLD_ID = 1017
const IMAGE_CONCURRENCY = 4

/** The keys a web page does not get to keep: the app's tab and search shortcuts. */
const FORWARDED = /^(t|w|k|p|\\|tab|pageup|pagedown|[1-9])$/i

/** True for a key press the app handles itself (Ctrl or Cmd plus one of the shortcut keys). */
export function isForwardedShortcut(input: {
  type: string
  key: string
  control: boolean
  meta: boolean
  alt: boolean
}): boolean {
  return (
    input.type === 'keyDown' &&
    (input.control || input.meta) &&
    !input.alt &&
    FORWARDED.test(input.key)
  )
}

/** The web page of a browser tab, when it really is one of this window's tabs. */
function guestOf(host: WebContents, guestId: unknown): WebContents {
  if (typeof guestId !== 'number' || !Number.isInteger(guestId)) throw new Error('Invalid page')
  const guest = webContents.fromId(guestId)
  if (
    !guest ||
    guest.isDestroyed() ||
    guest.getType() !== 'webview' ||
    guest.hostWebContents !== host
  )
    throw new Error('That page is not open')
  return guest
}

async function runInPage(guest: WebContents, op: PageOp): Promise<unknown> {
  return guest.executeJavaScriptInIsolatedWorld(WORLD_ID, [{ code: pageScriptSource(op) }])
}

let sessionReady = false

/** Locks the browser tabs' session down: no permissions, no downloads, a plain browser identity. */
function prepareSession(): void {
  if (sessionReady) return
  sessionReady = true
  const ses = session.fromPartition(BROWSER_PARTITION)
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
  ses.setPermissionCheckHandler(() => false)
  ses.on('will-download', (event) => event.preventDefault())
  // Sites sometimes refuse a browser that says it is Electron or names an app.
  const name = app.getName().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  ses.setUserAgent(
    ses
      .getUserAgent()
      .replace(/\s*Electron\/\S+/, '')
      .replace(new RegExp(`\\s*${name}/\\S+`, 'i'), '')
  )
}

/** Hardens each web page a browser tab opens, and passes the app's shortcuts back to the app. */
function guardGuest(guest: WebContents): void {
  const host = guest.hostWebContents
  guest.setWindowOpenHandler((details) => {
    // A new window opens in the same tab; the app never opens windows for a site.
    if (/^https?:/i.test(details.url)) setImmediate(() => void guest.loadURL(details.url))
    return { action: 'deny' }
  })
  const web = (event: { preventDefault(): void }, url: string): void => {
    if (!/^https?:/i.test(url) && url !== 'about:blank') event.preventDefault()
  }
  guest.on('will-navigate', (event, url) => web(event, url))
  guest.on('will-redirect', (event, url) => web(event, url))
  guest.on('before-input-event', (event, input) => {
    if (!isForwardedShortcut(input) || !host || host.isDestroyed()) return
    event.preventDefault()
    const shortcut: BrowserShortcut = {
      key: input.key,
      ctrlKey: input.control,
      metaKey: input.meta,
      shiftKey: input.shift,
      altKey: input.alt
    }
    host.send(IpcChannels.browserShortcut, shortcut)
  })
}

/** Must run before the app is ready to create windows: it hooks the creation of every web page. */
export function installBrowserGuard(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event, webPreferences, params) => {
      const src = params.src ?? ''
      if (src !== '' && src !== 'about:blank' && !/^https?:\/\//i.test(src)) {
        event.preventDefault()
        return
      }
      delete (webPreferences as { preload?: string }).preload
      delete (webPreferences as { preloadURL?: string }).preloadURL
      webPreferences.nodeIntegration = false
      webPreferences.nodeIntegrationInSubFrames = false
      webPreferences.contextIsolation = true
      webPreferences.sandbox = true
      webPreferences.webSecurity = true
      webPreferences.allowRunningInsecureContent = false
      params.partition = BROWSER_PARTITION
      params.allowpopups = undefined as never
      prepareSession()
    })
    if (contents.getType() === 'webview') guardGuest(contents)
  })
}

/**
 * Brings the app's window in front of Chrome once the login arrived, so the user does not have to
 * switch back. Windows only lets the foreground process take focus, so the window is raised
 * briefly as always-on-top.
 */
function bringToFront(host: WebContents): void {
  const win = BrowserWindow.fromWebContents(host)
  if (!win || win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.setAlwaysOnTop(true)
  win.focus()
  win.setAlwaysOnTop(false)
}

/** The one sign-in through Chrome that is waiting for the extension (plan 11). */
let handoff: HandoffServer | null = null

function stopHandoff(): void {
  const current = handoff
  handoff = null
  current?.close()
}

/** Picking and capturing in the web page of a browser tab (plan 10). */
export function registerBrowserIpc(getClips: () => ClipService | null): void {
  app.on('before-quit', stopHandoff)

  ipcMain.handle(
    IpcChannels.browserHandoffStart,
    async (event, guestId: unknown): Promise<BrowserHandoff> => {
      const guest = guestOf(event.sender, guestId)
      const host = event.sender
      const id = guestId as number
      // The address comes from the page itself, never from the renderer or the extension.
      let pageUrl: URL
      try {
        pageUrl = new URL(guest.getURL())
      } catch {
        throw new Error('Open a web page first')
      }
      if (!/^https?:$/.test(pageUrl.protocol)) throw new Error('Open a web page first')

      stopHandoff()
      const notify = (done: BrowserHandoffDone): void => {
        if (!host.isDestroyed()) host.send(IpcChannels.browserHandoffDone, done)
      }
      const server = await startHandoffServer({
        host: pageUrl.hostname,
        onCookies: async (url, cookies) => {
          const ses = session.fromPartition(BROWSER_PARTITION)
          let count = 0
          const failed: string[] = []
          for (const cookie of cookies) {
            try {
              await ses.cookies.set(toElectronCookie(cookie, url))
              count += 1
            } catch {
              // A cookie the session refuses is skipped; the rest still sign the user in.
              failed.push(cookie.name.slice(0, 60))
            }
          }
          notify({
            guestId: id,
            count,
            error: count === 0 ? 'No cookies could be loaded for this site.' : ''
          })
          if (count > 0) bringToFront(host)
          return { loaded: count, failed }
        },
        onEnd: (reason) => {
          if (handoff === server) handoff = null
          if (reason === 'expired' || reason === 'locked')
            notify({
              guestId: id,
              count: 0,
              error:
                reason === 'expired'
                  ? 'The code expired. Start again.'
                  : 'Too many wrong codes. Start again.'
            })
        }
      })
      handoff = server
      void shell.openExternal(pageUrl.href)
      return { pairing: server.pairing, host: pageUrl.hostname, expiresAt: server.expiresAt }
    }
  )

  ipcMain.handle(IpcChannels.browserHandoffCancel, (): void => stopHandoff())

  ipcMain.handle(
    IpcChannels.browserPick,
    async (event, guestId: unknown, op: unknown): Promise<PickResult> => {
      const guest = guestOf(event.sender, guestId)
      const step = checkPickOp(op)
      if (!step) throw new Error('Invalid selection step')
      return checkPickResult(await runInPage(guest, step))
    }
  )

  ipcMain.handle(
    IpcChannels.browserCapture,
    async (event, guestId: unknown): Promise<BrowserCapture> => {
      const guest = guestOf(event.sender, guestId)
      const clips = getClips()
      if (!clips) throw new Error('No vault is open')
      const page = checkExtract(await runInPage(guest, { op: 'extract' }))

      await clips.begin()
      const fetchFn = ((url: string, init: RequestInit) =>
        guest.session.fetch(url, init)) as Parameters<typeof downloadImage>[2]
      const stored = await mapLimit(page.images, IMAGE_CONCURRENCY, async (image) => {
        const url = /^https?:\/\//i.test(image.url) ? image.url : ''
        const got = await downloadImage(image.url, page.url, fetchFn)
        if (!got) return [image.key, { path: null, url }] as const
        try {
          const path = await clips.addImage(got.bytes, `image.${got.ext}`)
          return [image.key, { path, url }] as const
        } catch {
          return [image.key, { path: null, url }] as const
        }
      })
      return {
        title: page.title,
        url: page.url,
        html: page.html,
        images: Object.fromEntries(stored)
      }
    }
  )
}
