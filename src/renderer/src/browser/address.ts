/**
 * The web address a person typed, or null when it is not one. A missing scheme means https. Only
 * http and https are accepted, and a word with no dot (other than localhost or an IP address) is not
 * guessed at, so what is typed is never sent anywhere as a search.
 */
export function normalizeAddress(input: string): string | null {
  const text = input.trim()
  if (!text || /\s/.test(text)) return null
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text)
  if (hasScheme && !/^https?:\/\//i.test(text)) {
    // "localhost:3000" and "example.com:8080" look like a scheme; anything else with one is refused.
    if (!/^[\w.-]+:\d+(\/|$)/.test(text)) return null
  }
  const candidate = /^https?:\/\//i.test(text) ? text : `https://${text}`
  try {
    const url = new URL(candidate)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    if (url.username || url.password) return null
    const host = url.hostname
    const looksLikeHost =
      host === 'localhost' ||
      /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
      host.includes('.') ||
      host.includes(':')
    return looksLikeHost ? url.href : null
  } catch {
    return null
  }
}
