import { setAssetResolver } from '../renderer/src/lib/assetUrl'
import type { Sandbox } from './api'

const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml'
}

/**
 * Note images in the browser. The app serves them from disk through the cb-asset protocol; here
 * the bytes are in the shim, so each image is turned into a `blob:` address the page can load. The
 * address is kept while the bytes are the same ones, and replaced (and the old one freed) when
 * the file is written again.
 */
export function installImageResolver(sandbox: Sandbox): void {
  const made = new Map<string, { bytes: Uint8Array; url: string }>()
  setAssetResolver((noteId, name) => {
    const path = sandbox.imagePath(noteId, name)
    const bytes = path ? sandbox.fs.readBytesSync(path) : null
    if (!path || !bytes) return null
    const known = made.get(path)
    if (known?.bytes === bytes) return known.url
    if (known) URL.revokeObjectURL(known.url)
    const type =
      TYPES[name.slice(name.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream'
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }))
    made.set(path, { bytes, url })
    return url
  })
}
