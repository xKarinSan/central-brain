import { VIDEO_FRAME_PARAM } from '../../../shared/api'
export { parseStart, parseYouTube, type YouTubeRef } from '../../../shared/youtube'

/** `3:05`, or `1:02:03` from an hour on. */
export function formatTimestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const two = (n: number): string => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}

/** The link a timestamp points to. */
export function timestampUrl(id: string, seconds: number): string {
  return `https://youtu.be/${id}?t=${Math.max(0, Math.floor(seconds))}`
}

/** The address of the embedded player. */
export function embedUrl(id: string, start: number, frameKey?: string): string {
  const params = new URLSearchParams({ enablejsapi: '1', rel: '0', playsinline: '1' })
  if (frameKey) params.set(VIDEO_FRAME_PARAM, frameKey)
  if (start > 0) params.set('start', String(start))
  return `https://www.youtube-nocookie.com/embed/${id}?${params.toString()}`
}

/** Seconds from what a person types for a time: `754`, `12:34`, `1:02:03`. Null when it is not one. */
export function parseClock(input: string): number | null {
  const parts = input.trim().split(':')
  if (parts.length > 3 || !parts.every((p) => /^\d{1,5}$/.test(p))) return null
  return parts.reduce((total, p) => total * 60 + Number(p), 0)
}
