/** Adds `https://` to something typed like a domain, so "electronjs.org" works as a link. */
export function normalizeHref(input: string): string {
  const text = input.trim()
  if (!text) return ''
  if (/^[a-z][a-z0-9+.-]*:/i.test(text)) return text // already has a scheme (https:, mailto:, ...)
  return /^[^\s/]+\.[^\s/]+/.test(text) ? `https://${text}` : text
}
