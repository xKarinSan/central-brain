import { isSandbox } from '../lib/sandbox'

/** True when this build can take a snapshot: always on desktop, in Chromium browsers otherwise. */
export function canSnapshot(): boolean {
  if (!isSandbox) return true
  return 'CropTarget' in window && !!navigator.mediaDevices?.getDisplayMedia
}

export const SNAPSHOT_UNSUPPORTED = 'Snapshots in the web version need Chrome or Edge.'

const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()))

/** The picture of an element on screen, as PNG bytes. */
export async function captureElement(el: HTMLElement): Promise<Uint8Array> {
  el.scrollIntoView({ block: 'center' })
  await frame()
  await frame()
  const rect = el.getBoundingClientRect()
  // Whatever sits on top of the video (the page's top bar, a menu) would be in the picture.
  const inset = 3
  const points: [number, number][] = [
    [rect.left + inset, rect.top + inset],
    [rect.right - inset, rect.top + inset],
    [rect.left + inset, rect.bottom - inset],
    [rect.right - inset, rect.bottom - inset],
    [rect.left + rect.width / 2, rect.top + rect.height / 2]
  ]
  const visible = points.every(([x, y]) => document.elementFromPoint(x, y) === el)
  if (!visible)
    throw new Error('The video is not fully visible. Make the window larger and try again.')
  const box = { x: rect.left, y: rect.top, width: rect.width, height: rect.height }
  return isSandbox ? captureTab(box) : window.api.video.capture(box)
}

/** Browser: share the current tab for one frame and cut the video out of it. */
async function captureTab(box: {
  x: number
  y: number
  width: number
  height: number
}): Promise<Uint8Array> {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    preferCurrentTab: true
  } as DisplayMediaStreamOptions)
  try {
    const video = document.createElement('video')
    video.muted = true
    video.srcObject = stream
    await video.play()
    await new Promise((r) => setTimeout(r, 200)) // the first frames can be blank
    const scale = video.videoWidth / window.innerWidth
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(box.width * scale)
    canvas.height = Math.round(box.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('The snapshot could not be drawn')
    ctx.drawImage(
      video,
      box.x * scale,
      box.y * scale,
      box.width * scale,
      box.height * scale,
      0,
      0,
      canvas.width,
      canvas.height
    )
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
    if (!blob) throw new Error('The snapshot could not be saved')
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    stream.getTracks().forEach((t) => t.stop())
  }
}
