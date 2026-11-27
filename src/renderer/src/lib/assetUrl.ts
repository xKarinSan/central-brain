import { ASSET_SCHEME } from '@shared/api'

/** `files/<name>`, the relative form an image is stored in. */
const STORED = /^files\/[^/\\]+$/

/**
 * What the page loads for a stored image path. Notes keep a path relative to their own folder, so
 * the file stays next to main.md and the Markdown works in any other editor. The app serves it
 * through the cb-asset protocol. Anything else (a web URL, a data URI) is left alone.
 */
export function assetUrl(noteId: string, src: string): string {
  if (!STORED.test(src)) return src
  const name = src.slice('files/'.length)
  return `${ASSET_SCHEME}://note/${encodeURIComponent(noteId)}/files/${encodeURIComponent(name)}`
}
