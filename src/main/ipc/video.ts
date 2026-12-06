import { BrowserWindow, ipcMain, session } from 'electron'
import { IpcChannels, VIDEO_FRAME_PARAM, type VideoFrame, type VideoRect } from '../../shared/api'

const MAX_SIDE = 4000
const MIN_SIDE = 16
const PLAYER_HOSTS = ['https://www.youtube-nocookie.com/*']

/** The region of the window to capture, or null when it is not a sane region inside the window. */
export function checkRect(rect: unknown, width: number, height: number): VideoRect | null {
  if (typeof rect !== 'object' || rect === null) return null
  const r = rect as Record<string, unknown>
  const { x, y, width: w, height: h } = r
  if (![x, y, w, h].every((n) => typeof n === 'number' && Number.isFinite(n))) return null
  const box = {
    x: Math.round(x as number),
    y: Math.round(y as number),
    width: Math.round(w as number),
    height: Math.round(h as number)
  }
  if (box.width < MIN_SIDE || box.height < MIN_SIDE) return null
  if (box.width > MAX_SIDE || box.height > MAX_SIDE) return null
  // One pixel of slack for rounding
  if (box.x < -1 || box.y < -1 || box.x + box.width > width + 1 || box.y + box.height > height + 1)
    return null
  return { ...box, x: Math.max(0, box.x), y: Math.max(0, box.y) }
}

const MAX_FRAME_BYTES = 25 * 1024 * 1024

/**
 * Run inside the player's own page: draws the video element to a canvas. Inside that page the
 * canvas is not cross-origin, so it can be read; from the app's page it could not.
 */
const READ_VIDEO = `(() => {
  const v = document.querySelector('video')
  if (!v || !v.videoWidth || !v.videoHeight || v.readyState < 2) return null
  const c = document.createElement('canvas')
  c.width = v.videoWidth
  c.height = v.videoHeight
  c.getContext('2d').drawImage(v, 0, 0)
  return JSON.stringify({ data: c.toDataURL('image/png'), seconds: v.currentTime })
})()`

/** The player's page among the frames of a window, found by the key in its address. */
export function findPlayerFrame(
  frames: Electron.WebFrameMain[],
  key: string
): Electron.WebFrameMain | null {
  for (const frame of frames) {
    try {
      const url = new URL(frame.url)
      if (
        url.origin === 'https://www.youtube-nocookie.com' &&
        url.searchParams.get(VIDEO_FRAME_PARAM) === key
      )
        return frame
    } catch {
      // not an address
    }
  }
  return null
}

/**
 * Video snapshots. A YouTube player is a cross-origin frame, which a page cannot draw to a canvas,
 * so the page asks for a region of its own window and gets the pixels back as a PNG. The region is
 * checked against the window; nothing else (no path, no other window) can be asked for.
 */
export function registerVideoIpc(): void {
  ipcMain.handle(IpcChannels.videoCapture, async (event, rect: unknown): Promise<Uint8Array> => {
    const window = BrowserWindow.fromWebContents(event.sender)
    if (!window) throw new Error('No window to capture')
    const [width, height] = window.getContentSize()
    const box = checkRect(rect, width, height)
    if (!box) throw new Error('The video is not fully visible. Scroll it into view and try again.')
    const image = await event.sender.capturePage(box)
    if (image.isEmpty()) throw new Error('The snapshot came back empty')
    return new Uint8Array(image.toPNG())
  })

  // The picture of the video itself, read out of the player's page. Only a player of ours (an
  // address on the player's host with our key in it) is touched, and only this fixed script runs.
  ipcMain.handle(
    IpcChannels.videoFrame,
    async (event, key: unknown): Promise<VideoFrame | null> => {
      if (typeof key !== 'string' || !/^[a-z0-9]{6,40}$/.test(key))
        throw new Error('Invalid player')
      const frame = findPlayerFrame(event.sender.mainFrame.framesInSubtree, key)
      if (!frame) return null
      const text: unknown = await frame.executeJavaScript(READ_VIDEO)
      if (typeof text !== 'string') return null
      const { data, seconds } = JSON.parse(text) as { data: string; seconds: number }
      const prefix = 'data:image/png;base64,'
      if (!data.startsWith(prefix) || !Number.isFinite(seconds) || seconds < 0) return null
      const png = Buffer.from(data.slice(prefix.length), 'base64')
      if (png.byteLength === 0 || png.byteLength > MAX_FRAME_BYTES) return null
      return { png: new Uint8Array(png), seconds }
    }
  )

  // The app's pages come from file://, which sends no referrer. YouTube refuses to play an embed
  // with none ("error 153"), so the embed's requests get one.
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: PLAYER_HOSTS }, (details, done) => {
    const headers = details.requestHeaders
    const has = Object.keys(headers).some((k) => k.toLowerCase() === 'referer')
    if (!has) headers['Referer'] = 'https://localhost/'
    done({ requestHeaders: headers })
  })
}
