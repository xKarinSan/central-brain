import { ASSET_SCHEME } from '@shared/api'

/** `files/<name>`, the relative form an image is stored in. */
const STORED = /^files\/[^/\\]+$/

/** Gives the address to load a stored image from, or null when there is no such image. */
export type AssetResolver = (noteId: string, name: string) => string | null

let resolver: AssetResolver | null = null

/**
 * Replaces the cb-asset protocol. The web sandbox has no protocol handler, so it hands out
 * `blob:` addresses made from the files it keeps in the browser.
 */
export function setAssetResolver(next: AssetResolver | null): void {
  resolver = next
}

/** An address that loads nothing, for an image the sandbox cannot find. */
const MISSING = 'data:,'

/**
 * What the page loads for a stored image path. Notes keep a path relative to their own folder, so
 * the file stays next to main.md and the Markdown works in any other editor. The app serves it
 * through the cb-asset protocol. Anything else (a web URL, a data URI) is left alone.
 */
export function assetUrl(noteId: string, src: string): string {
  if (!STORED.test(src)) return src
  const name = src.slice('files/'.length)
  if (resolver) return resolver(noteId, name) ?? MISSING
  return `${ASSET_SCHEME}://note/${encodeURIComponent(noteId)}/files/${encodeURIComponent(name)}`
}
