// The address of a YouTube video, taken apart. Shared by the editor and the main process.

/** A YouTube video address, taken apart. `start` is in whole seconds (0 when there is none). */
export interface YouTubeRef {
  id: string
  start: number
}

const ID = /^[\w-]{11}$/
const WEB_URL = /^https?:\/\/\S+$/i

/** Seconds from a `t=` or `start=` value: `754`, `754s`, `12m34s`, `1h2m3s`. */
export function parseStart(value: string | null): number {
  if (!value) return 0
  if (/^\d+$/.test(value)) return Number(value)
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i.exec(value)
  if (!m || !(m[1] || m[2] || m[3])) return 0
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)
}

/** The video id and start time of a YouTube address, or null for anything else. */
export function parseYouTube(input: string): YouTubeRef | null {
  const text = input.trim()
  if (!WEB_URL.test(text)) return null
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return null
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, '')
  let id: string | null = null
  if (host === 'youtu.be') {
    id = url.pathname.split('/')[1] ?? null
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const [, kind, second] = url.pathname.split('/')
    if (kind === 'watch') id = url.searchParams.get('v')
    else if (kind === 'shorts' || kind === 'embed' || kind === 'live') id = second ?? null
  }
  if (!id || !ID.test(id)) return null
  const start = parseStart(url.searchParams.get('t') ?? url.searchParams.get('start'))
  return { id, start }
}
