import { MAX_IMAGE_BYTES } from '../../shared/api'

/**
 * The image type of some bytes, as a file extension the notes accept, or null. Decided from the
 * bytes and not the address or the server's word, so a page cannot pass off anything else as a
 * picture. AVIF and other formats a note cannot show are null.
 */
export function sniffImage(bytes: Uint8Array): 'png' | 'jpg' | 'gif' | 'webp' | 'svg' | null {
  const b = bytes
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)
    return 'png'
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg'
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38)
    return 'gif'
  if (
    b.length >= 12 &&
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50
  )
    return 'webp'
  // An SVG may open with a BOM, comments, an XML declaration or a doctype before its <svg> tag.
  const head = new TextDecoder().decode(b.subarray(0, 2048))
  const lead = String.raw`(?:\s|<!--[\s\S]*?-->)*`
  const svg = new RegExp(
    `^\uFEFF?${lead}(?:<\\?xml[\\s\\S]*?\\?>${lead})?(?:<!doctype\\s+svg[^>]*>${lead})?<svg[\\s>/]`,
    'i'
  )
  if (svg.test(head)) return 'svg'
  return null
}

/** The bytes of a `data:image/...;base64,` address, or null for anything else or too large. */
export function decodeDataImage(url: string): Uint8Array | null {
  const m = /^data:image\/[\w.+-]+;base64,([A-Za-z0-9+/=\s]+)$/i.exec(url)
  if (!m) return null
  const bytes = Buffer.from(m[1], 'base64')
  return bytes.byteLength > 0 && bytes.byteLength <= MAX_IMAGE_BYTES ? new Uint8Array(bytes) : null
}

type FetchLike = (
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal; referrer?: string }
) => Promise<{
  ok: boolean
  headers: { get(name: string): string | null }
  arrayBuffer(): Promise<ArrayBuffer>
}>

/**
 * Downloads one image of a captured page, or null when it cannot be had or is not a picture a note
 * can hold. Only web addresses are fetched, within the time and size limits, with the page as the
 * referrer (many image servers refuse a request without one).
 */
export async function downloadImage(
  url: string,
  pageUrl: string,
  fetchFn: FetchLike,
  timeoutMs = 15000
): Promise<{ bytes: Uint8Array; ext: string } | null> {
  try {
    if (url.startsWith('data:')) {
      const bytes = decodeDataImage(url)
      const ext = bytes && sniffImage(bytes)
      return bytes && ext ? { bytes, ext } : null
    }
    if (!/^https?:\/\//i.test(url)) return null
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetchFn(url, {
        // The referrer goes in the `referrer` option: a `Referer` header is refused by the network
        // layer ("invalid referrer"), which cancelled every image of a real site.
        headers: { Accept: 'image/*' },
        signal: controller.signal,
        ...(/^https?:\/\//i.test(pageUrl) ? { referrer: pageUrl } : {})
      })
      if (!response.ok) return null
      const declared = Number(response.headers.get('content-length'))
      if (Number.isFinite(declared) && declared > MAX_IMAGE_BYTES) return null
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) return null
      const ext = sniffImage(bytes)
      return ext ? { bytes, ext } : null
    } finally {
      clearTimeout(timer)
    }
  } catch {
    return null
  }
}

/** Runs `task` over the items, at most `limit` at once, keeping the order of the results. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const at = next++
      results[at] = await task(items[at])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}
