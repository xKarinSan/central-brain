import { MAX_IMAGE_BYTES } from '@shared/api'

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml']

/** Longest side, in pixels, of a photo kept in a diagram. Larger ones are scaled down. */
export const MAX_IMAGE_SIDE = 2000

export interface LoadedImage {
  dataURL: string
  mimeType: string
  width: number
  height: number
}

const readAsDataURL = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('The image could not be read'))
    reader.readAsDataURL(blob)
  })

const decode = (dataURL: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('The image could not be read'))
    img.src = dataURL
  })

/**
 * Checks an image and turns it into a data URL for the diagram's `files` map. PNG, JPG and WebP
 * wider or taller than MAX_IMAGE_SIDE are scaled down (GIFs keep their animation, SVGs stay
 * vector). Throws a message fit to show the user.
 */
export async function loadImage(blob: Blob): Promise<LoadedImage> {
  const type = blob.type === 'image/jpg' ? 'image/jpeg' : blob.type
  if (!IMAGE_TYPES.includes(type)) throw new Error('Use a PNG, JPG, GIF, WebP or SVG image')
  if (blob.size === 0) throw new Error('The image is empty')
  if (blob.size > MAX_IMAGE_BYTES) throw new Error('The image is larger than 25 MB')

  const original = await readAsDataURL(blob)
  const img = await decode(original)
  const width = img.naturalWidth || 300
  const height = img.naturalHeight || 150
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(width, height))
  const resizable = type === 'image/png' || type === 'image/jpeg' || type === 'image/webp'
  if (scale === 1 || !resizable) return { dataURL: original, mimeType: type, width, height }

  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const context = canvas.getContext('2d')
  if (!context) return { dataURL: original, mimeType: type, width, height }
  context.drawImage(img, 0, 0, canvas.width, canvas.height)
  return {
    dataURL: canvas.toDataURL(type, 0.92),
    mimeType: type,
    width: canvas.width,
    height: canvas.height
  }
}

/** The first image on the system clipboard, or null when there is none. */
export async function readClipboardImage(): Promise<Blob | null> {
  const items = await navigator.clipboard.read()
  for (const item of items) {
    const type = item.types.find((t) => IMAGE_TYPES.includes(t))
    if (type) return item.getType(type)
  }
  return null
}
