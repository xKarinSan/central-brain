import { lookup } from 'dns/promises'
import { readFile } from 'fs/promises'
import type { LinkPreview } from '../../shared/api'
import { parseYouTube } from '../../shared/youtube'
import { atomicWrite } from './atomicWrite'
import {
  detectCharset,
  isBlockedHostname,
  isPublicAddress,
  parsePreview,
  resolveHttpUrl
} from './linkPreviewParse'

/** A cached preview is used without asking the site again for this long. */
const FRESH_MS = 7 * 24 * 60 * 60 * 1000
/** After a failed fetch, do not try the same URL again for this long. */
const RETRY_MS = 5 * 60 * 1000
const TIMEOUT_MS = 6000
const MAX_PAGE_BYTES = 512 * 1024
const MAX_IMAGE_BYTES = 300 * 1024
const MAX_REDIRECTS = 3
const MAX_CACHED = 500
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']

interface Entry {
  data: LinkPreview
  fetchedAt: number
}

export interface LinkPreviewDeps {
  /** Where the cache is kept between runs. */
  cacheFile: string
  fetch?: typeof fetch
  /** Resolves a hostname to every address it points at. */
  resolve?: (hostname: string) => Promise<string[]>
  now?: () => number
}

/**
 * Fetches Open Graph data for a link and caches it, in memory and in a file, so cards still show
 * offline. A card appears on its own whenever a note with a link is opened, and the note may not be
 * the user's own, so only public web addresses are fetched: not localhost, not private networks, not
 * unusual ports, and every redirect is checked again. A hostname that changes its answer between the
 * check and the request (DNS rebinding) is not defended against.
 */
export class LinkPreviewService {
  private readonly fetchImpl: typeof fetch
  private readonly resolve: (hostname: string) => Promise<string[]>
  private readonly now: () => number
  private loading: Promise<Map<string, Entry>> | null = null
  private readonly failedUntil = new Map<string, number>()
  private readonly inflight = new Map<string, Promise<LinkPreview | null>>()
  private saving: Promise<void> = Promise.resolve()

  constructor(private readonly deps: LinkPreviewDeps) {
    this.fetchImpl = deps.fetch ?? fetch
    this.resolve =
      deps.resolve ??
      (async (hostname) => (await lookup(hostname, { all: true })).map((a) => a.address))
    this.now = deps.now ?? Date.now
  }

  /** The preview for a link, or null when the page has nothing to show or cannot be reached. */
  async preview(rawUrl: string): Promise<LinkPreview | null> {
    const url = normalizeUrl(rawUrl)
    if (!url) return null
    const cache = await this.load()
    const hit = cache.get(url)
    if (hit && this.now() - hit.fetchedAt < FRESH_MS) return hit.data
    if ((this.failedUntil.get(url) ?? 0) > this.now()) return hit?.data ?? null

    let pending = this.inflight.get(url)
    if (!pending) {
      pending = this.refresh(url).finally(() => this.inflight.delete(url))
      this.inflight.set(url, pending)
    }
    return (await pending) ?? hit?.data ?? null
  }

  private async refresh(url: string): Promise<LinkPreview | null> {
    try {
      const data = await this.fetchPreview(url)
      if (data) {
        const cache = await this.load()
        cache.set(url, { data, fetchedAt: this.now() })
        this.persist(cache)
        return data
      }
    } catch {
      // unreachable, blocked, too slow or malformed: fall through
    }
    this.failedUntil.set(url, this.now() + RETRY_MS)
    return null
  }

  // ---- fetching ----

  /**
   * YouTube puts its Open Graph tags about 870 KB into a 1.5 MB page, past the page limit, so a
   * video is asked of its oEmbed endpoint instead: a few hundred bytes with the title and channel.
   */
  private async fetchYouTube(url: string, id: string): Promise<LinkPreview | null> {
    const watch = `https://www.youtube.com/watch?v=${id}`
    const res = await this.get(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`,
      'application/json',
      64 * 1024,
      (type) => /json/i.test(type)
    )
    if (!res || res.truncated) return null
    const data = JSON.parse(new TextDecoder('utf-8').decode(res.bytes)) as {
      title?: unknown
      author_name?: unknown
    }
    const title = typeof data.title === 'string' ? data.title.trim().slice(0, 200) : ''
    if (!title) return null
    return {
      url,
      title,
      description:
        typeof data.author_name === 'string' ? data.author_name.trim().slice(0, 300) : '',
      host: 'youtube.com',
      image: await this.fetchImage(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`)
    }
  }

  private async fetchPreview(url: string): Promise<LinkPreview | null> {
    const video = parseYouTube(url)
    if (video) return this.fetchYouTube(url, video.id)
    const page = await this.get(url, 'text/html,application/xhtml+xml', MAX_PAGE_BYTES, (type) =>
      /html/i.test(type)
    )
    if (!page) return null
    const head = new TextDecoder('utf-8').decode(page.bytes.subarray(0, 4096))
    const html = decode(page.bytes, detectCharset(page.contentType, head))
    const parsed = parsePreview(html, page.finalUrl)
    if (!parsed.title && !parsed.description) return null
    return {
      url,
      title: parsed.title,
      description: parsed.description,
      host: new URL(page.finalUrl).hostname.replace(/^www\./, ''),
      image: parsed.image ? await this.fetchImage(parsed.image) : null
    }
  }

  private async fetchImage(url: string): Promise<string | null> {
    try {
      const image = await this.get(url, 'image/*', MAX_IMAGE_BYTES, (type) =>
        IMAGE_TYPES.some((t) => type.toLowerCase().startsWith(t))
      )
      if (!image || image.truncated) return null
      const type = image.contentType?.split(';')[0].trim() ?? 'image/png'
      return `data:${type};base64,${Buffer.from(image.bytes).toString('base64')}`
    } catch {
      return null // a missing image never loses the card
    }
  }

  /** GET with public-address checks on every hop, a time limit and a size limit. */
  private async get(
    start: string,
    accept: string,
    maxBytes: number,
    typeOk: (contentType: string) => boolean
  ): Promise<{
    bytes: Uint8Array
    contentType: string | null
    finalUrl: string
    truncated: boolean
  } | null> {
    let current = start
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    try {
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        if (!(await this.isAllowed(current))) return null
        const res = await this.fetchImpl(current, {
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'user-agent': 'CentralBrain-LinkPreview/1.0', accept }
        })
        if (res.status >= 300 && res.status < 400) {
          const next = resolveHttpUrl(res.headers.get('location') ?? undefined, current)
          if (!next) return null
          current = next
          continue
        }
        const type = res.headers.get('content-type')
        if (!res.ok || !type || !typeOk(type)) return null
        const { bytes, truncated } = await readLimited(res, maxBytes)
        return { bytes, contentType: type, finalUrl: current, truncated }
      }
      return null // too many redirects
    } finally {
      clearTimeout(timer)
    }
  }

  private async isAllowed(rawUrl: string): Promise<boolean> {
    const url = new URL(rawUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
    if (url.username || url.password) return false
    if (url.port !== '' && url.port !== '80' && url.port !== '443') return false
    const host = url.hostname.replace(/^\[|\]$/g, '')
    if (isBlockedHostname(host)) return false
    const addresses = /^[\d.]+$|:/.test(host) ? [host] : await this.resolve(host)
    return addresses.length > 0 && addresses.every(isPublicAddress)
  }

  // ---- cache ----

  /** Reads the cache file once. Concurrent callers share the one read and so the one map. */
  private load(): Promise<Map<string, Entry>> {
    this.loading ??= this.readCacheFile()
    return this.loading
  }

  private async readCacheFile(): Promise<Map<string, Entry>> {
    const map = new Map<string, Entry>()
    try {
      const raw = JSON.parse(await readFile(this.deps.cacheFile, 'utf8')) as Record<string, Entry>
      for (const [url, entry] of Object.entries(raw)) {
        if (entry?.data?.url && typeof entry.fetchedAt === 'number') map.set(url, entry)
      }
    } catch {
      // no cache yet, or an unreadable one: start empty
    }
    return map
  }

  private persist(cache: Map<string, Entry>): void {
    const newest = [...cache.entries()].sort((a, b) => b[1].fetchedAt - a[1].fetchedAt)
    for (const [url] of newest.slice(MAX_CACHED)) cache.delete(url)
    const text = JSON.stringify(Object.fromEntries(cache))
    this.saving = this.saving
      .then(() => atomicWrite(this.deps.cacheFile, text))
      .catch(() => undefined)
  }

  /** Resolves once every cache write so far has finished. For tests and shutdown. */
  flush(): Promise<void> {
    return this.saving
  }
}

/** The URL without its #fragment, or null when it is not an http(s) URL. */
export function normalizeUrl(raw: string): string | null {
  if (typeof raw !== 'string' || raw.length > 2048) return null
  try {
    const url = new URL(raw.trim())
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    url.hash = ''
    return url.toString()
  } catch {
    return null
  }
}

function decode(bytes: Uint8Array, charset: string | null): string {
  try {
    return new TextDecoder(charset ?? 'utf-8').decode(bytes)
  } catch {
    return new TextDecoder('utf-8').decode(bytes) // unknown charset label
  }
}

/** Reads a response body up to a limit. `truncated` is true when there was more. */
async function readLimited(
  res: Response,
  maxBytes: number
): Promise<{ bytes: Uint8Array; truncated: boolean }> {
  if (!res.body) return { bytes: new Uint8Array(), truncated: false }
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  let truncated = false
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    chunks.push(value)
    if (total >= maxBytes) {
      truncated = true
      await reader.cancel().catch(() => undefined)
      break
    }
  }
  const bytes = new Uint8Array(Math.min(total, maxBytes))
  let offset = 0
  for (const chunk of chunks) {
    const take = chunk.subarray(0, Math.max(0, bytes.length - offset))
    bytes.set(take, offset)
    offset += take.byteLength
  }
  return { bytes, truncated: truncated && total > maxBytes }
}
