import type { BrowserPickOp, PickBox, PickResult } from '../../shared/api'
import { MAX_HTML_CHARS, MAX_IMAGES, type PageExtract, type PageOp } from './pageScript'

const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
const unit = (n: unknown): n is number => finite(n) && n >= -0.5 && n <= 1.5

/** A pick step from the renderer, or null when it is not one. Nothing but numbers reaches the page. */
export function checkPickOp(value: unknown): BrowserPickOp | null {
  if (typeof value !== 'object' || value === null) return null
  const v = value as Record<string, unknown>
  switch (v.op) {
    case 'hover':
      return unit(v.fx) && unit(v.fy) ? { op: 'hover', fx: v.fx, fy: v.fy } : null
    case 'point':
      return unit(v.fx) && unit(v.fy) && typeof v.add === 'boolean'
        ? { op: 'point', fx: v.fx, fy: v.fy, add: v.add }
        : null
    case 'rect':
      return unit(v.fx0) && unit(v.fy0) && unit(v.fx1) && unit(v.fy1)
        ? { op: 'rect', fx0: v.fx0, fy0: v.fy0, fx1: v.fx1, fy1: v.fy1 }
        : null
    case 'relation':
      return v.to === 'parent' || v.to === 'child' ? { op: 'relation', to: v.to } : null
    case 'scroll':
      return finite(v.dx) && finite(v.dy) && Math.abs(v.dx) <= 5000 && Math.abs(v.dy) <= 5000
        ? { op: 'scroll', dx: v.dx, dy: v.dy }
        : null
    case 'boxes':
      return { op: 'boxes' }
    case 'clear':
      return { op: 'clear' }
    default:
      return null
  }
}

/** What the page answered to a pick step, checked again (the page is not trusted). */
export function checkPickResult(text: unknown): PickResult {
  const empty: PickResult = { boxes: [], label: '', count: 0 }
  if (typeof text !== 'string' || text.length > 1_000_000) return empty
  try {
    const v = JSON.parse(text) as Record<string, unknown>
    const boxes: PickBox[] = []
    if (Array.isArray(v.boxes)) {
      for (const b of v.boxes.slice(0, 500)) {
        const { fx, fy, fw, fh } = (b ?? {}) as Record<string, unknown>
        if (finite(fx) && finite(fy) && finite(fw) && finite(fh)) boxes.push({ fx, fy, fw, fh })
      }
    }
    return {
      boxes,
      label: typeof v.label === 'string' ? v.label.slice(0, 80) : '',
      count: finite(v.count) ? Math.max(0, Math.min(100000, Math.floor(v.count))) : boxes.length
    }
  } catch {
    return empty
  }
}

/** What `extract` answered: the capture, or the reason there is none. Throws a readable message. */
export function checkExtract(text: unknown): PageExtract {
  if (typeof text !== 'string') throw new Error('The page did not answer')
  let v: Record<string, unknown>
  try {
    v = JSON.parse(text) as Record<string, unknown>
  } catch {
    throw new Error('The page gave an unreadable answer')
  }
  if (typeof v.error === 'string') throw new Error(v.error.slice(0, 200))
  if (typeof v.html !== 'string' || v.html.length > MAX_HTML_CHARS)
    throw new Error('The selection is too large')
  if (typeof v.title !== 'string' || typeof v.url !== 'string')
    throw new Error('The page gave an unreadable answer')
  const images: PageExtract['images'] = []
  if (Array.isArray(v.images)) {
    for (const item of v.images.slice(0, MAX_IMAGES)) {
      const { key, url, alt } = (item ?? {}) as Record<string, unknown>
      if (typeof key === 'string' && /^i\d{1,3}$/.test(key) && typeof url === 'string')
        images.push({ key, url, alt: typeof alt === 'string' ? alt.slice(0, 300) : '' })
    }
  }
  return { title: v.title.slice(0, 500), url: v.url.slice(0, 2048), html: v.html, images }
}

export type { PageOp }
