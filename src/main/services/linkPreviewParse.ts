import { isIP } from 'net'

export interface ParsedPreview {
  title: string
  description: string
  /** Absolute http(s) URL of the page's image, or null. */
  image: string | null
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“'
}

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body[0] === '#') {
      const code =
        body[1].toLowerCase() === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match
  })
}

const clean = (text: string | undefined, max: number): string => {
  const flat = decodeEntities(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  return flat.length > max ? flat.slice(0, max - 1).trimEnd() + '…' : flat
}

/** Attributes of one tag, with quotes removed. Names are lowercased. */
function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {}
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
  for (const m of tag.matchAll(pattern)) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? ''
  return out
}

/** Resolves a possibly relative URL against the page. Only http and https are allowed. */
export function resolveHttpUrl(value: string | undefined, base: string): string | null {
  if (!value) return null
  try {
    const url = new URL(decodeEntities(value).trim(), base)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

/**
 * Reads the title, description and image from a page's <head>: Open Graph first, then Twitter
 * card tags, then the plain <title> and description. Tolerant of sloppy HTML, since it only looks
 * at tags and never builds a document.
 */
export function parsePreview(html: string, baseUrl: string): ParsedPreview {
  const head = html.split(/<\/head>/i)[0].replace(/<!--[\s\S]*?-->/g, '')
  const meta: Record<string, string> = {}
  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs = attributes(tag.slice(5))
    const key = (attrs.property ?? attrs.name ?? '').toLowerCase()
    if (key && attrs.content !== undefined && !(key in meta)) meta[key] = attrs.content
  }
  const pageTitle = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1]
  return {
    title: clean(meta['og:title'] ?? meta['twitter:title'] ?? pageTitle, 200),
    description: clean(
      meta['og:description'] ?? meta['twitter:description'] ?? meta['description'],
      300
    ),
    image: resolveHttpUrl(
      meta['og:image'] ?? meta['og:image:url'] ?? meta['twitter:image'],
      baseUrl
    )
  }
}

/** The charset named in a Content-Type header or a <meta charset>, if any. */
export function detectCharset(contentType: string | null, head: string): string | null {
  const fromHeader = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType ?? '')?.[1]
  if (fromHeader) return fromHeader
  return /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1] ?? null
}

/** True for an address on the public internet. Loopback, private, link-local and reserved ranges are not. */
export function isPublicAddress(address: string): boolean {
  const version = isIP(address)
  if (version === 4) {
    const [a, b, c] = address.split('.').map(Number)
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false
    if (a === 100 && b >= 64 && b <= 127) return false // carrier-grade NAT
    if (a === 169 && b === 254) return false // link-local, cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return false
    if (a === 192 && b === 168) return false
    if (a === 192 && b === 0 && c === 0) return false
    if (a === 198 && (b === 18 || b === 19)) return false
    return true
  }
  if (version === 6) {
    const lower = address.toLowerCase()
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower)
    if (mapped) return isPublicAddress(mapped[1])
    if (lower === '::' || lower === '::1') return false
    if (/^f[cd]/.test(lower)) return false // unique local
    if (/^fe[89ab]/.test(lower)) return false // link-local
    if (lower.startsWith('ff')) return false // multicast
    return true
  }
  return false
}

/** Hostnames that are never fetched, whatever they resolve to. */
export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.lan') ||
    (!host.includes('.') && isIP(host) === 0)
  )
}
