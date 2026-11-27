import type { LinkPreview } from '@shared/api'

const known = new Map<string, LinkPreview>()
const pending = new Map<string, Promise<LinkPreview | null>>()

/**
 * The preview for a link, asked of the main process once per link while the app is open. A link
 * with no preview is not remembered, so it is tried again the next time a card for it appears (the
 * main process keeps its own cache and retry delay).
 */
export function fetchPreview(url: string): Promise<LinkPreview | null> {
  const hit = known.get(url)
  if (hit) return Promise.resolve(hit)
  let request = pending.get(url)
  if (!request) {
    request = window.api.link
      .preview(url)
      .then((preview) => {
        if (preview) known.set(url, preview)
        return preview
      })
      .catch(() => null)
      .finally(() => pending.delete(url))
    pending.set(url, request)
  }
  return request
}

/** Hostname for display without a leading "www.", or the text itself when it is not a URL. */
export function displayHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
