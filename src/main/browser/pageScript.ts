/**
 * The one script that runs inside a web page of a browser tab (plan 10). It is a single
 * self-contained function: main turns it into source with `pageScriptSource` and runs it in an
 * isolated world of the page, so the page's own scripts can neither see nor change it. Nothing
 * outside its body may be referenced from it, because only the body travels.
 *
 * It does what the browser's inspect-element picker does (outline what is under the pointer, select
 * an element, widen it to its parent, select everything inside a rectangle) and, on `extract`,
 * reads the selected elements out as simple HTML with absolute addresses. Positions come and go as
 * fractions of the visible area, so the app's zoom never matters.
 */
import type { BrowserPickOp } from '../../shared/api'

export type PageOp = BrowserPickOp | { op: 'extract' }

export const MAX_HTML_CHARS = 2 * 1024 * 1024
export const MAX_IMAGES = 200

/** The shape `extract` answers with (before main checks it again). */
export interface PageExtract {
  title: string
  url: string
  html: string
  images: { key: string; url: string; alt: string }[]
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export function pageScript(args: PageOp & { maxHtml: number; maxImages: number }): string {
  const W: any = window
  const vw = Math.max(1, window.innerWidth)
  const vh = Math.max(1, window.innerHeight)
  const state: { sel: any[] } = (W.__cbPick = W.__cbPick || { sel: [] })

  const SKIP = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'TEMPLATE',
    'SVG',
    'CANVAS',
    'INPUT',
    'SELECT',
    'TEXTAREA',
    'BUTTON',
    'LINK',
    'META',
    'HEAD',
    'OBJECT',
    'EMBED',
    'SOURCE',
    'TRACK',
    'DIALOG'
  ])
  const TEXT = new Set([
    'P',
    'H1',
    'H2',
    'H3',
    'H4',
    'H5',
    'H6',
    'LI',
    'PRE',
    'BLOCKQUOTE',
    'TD',
    'TH'
  ])
  const MEDIA = new Set(['IMG', 'VIDEO', 'IFRAME', 'PICTURE'])

  const tag = (el: any): string => String(el.tagName || '').toUpperCase()
  const isRoot = (el: any): boolean => el === document.body || el === document.documentElement

  function hidden(el: any): boolean {
    const cs = getComputedStyle(el)
    return cs.display === 'none' || cs.visibility === 'hidden'
  }

  function box(el: any): { fx: number; fy: number; fw: number; fh: number } {
    const r = el.getBoundingClientRect()
    return { fx: r.left / vw, fy: r.top / vh, fw: r.width / vw, fh: r.height / vh }
  }

  function label(el: any): string {
    if (!el) return ''
    let text = String(el.tagName || '').toLowerCase()
    if (el.id) text += '#' + el.id
    else if (typeof el.className === 'string' && el.className.trim())
      text += '.' + el.className.trim().split(/\s+/)[0]
    return text.slice(0, 60)
  }

  function deepAt(x: number, y: number): any {
    let el: any = document.elementFromPoint(x, y)
    while (el && el.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y)
      if (!inner || inner === el) break
      el = inner
    }
    return el
  }

  /** The element a pointer means: the innermost one, lifted out of inline text to its block. */
  function pickAt(fx: number, fy: number): any {
    let el = deepAt(fx * vw, fy * vh)
    if (!el || isRoot(el)) return null
    while (el.parentElement && !isRoot(el.parentElement)) {
      const display = getComputedStyle(el).display
      if (!display.startsWith('inline') || MEDIA.has(tag(el))) break
      el = el.parentElement
    }
    return el
  }

  function hasContent(el: any): boolean {
    if (MEDIA.has(tag(el))) return true
    if ((el.textContent || '').trim().length > 0) return true
    return !!el.querySelector('img,video,iframe,picture')
  }

  function collect(x0: number, y0: number, x1: number, y1: number): any[] {
    const out: any[] = []
    let visited = 0
    function walk(el: any): void {
      if (++visited > 20000 || SKIP.has(tag(el)) || hidden(el)) return
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) {
        const w = Math.min(r.right, x1) - Math.max(r.left, x0)
        const h = Math.min(r.bottom, y1) - Math.max(r.top, y0)
        if (w > 0 && h > 0) {
          const ratio = (w * h) / (r.width * r.height)
          if (ratio >= (TEXT.has(tag(el)) ? 0.5 : 0.6) && hasContent(el)) {
            out.push(el)
            return
          }
        }
      }
      const kids: any[] = Array.from(el.children)
      if (el.shadowRoot) kids.push(...Array.from(el.shadowRoot.children))
      for (const kid of kids) walk(kid)
    }
    walk(document.body)
    return out
  }

  function answer(hover: any): string {
    state.sel = state.sel.filter((el) => el.isConnected)
    const last = hover ?? state.sel[state.sel.length - 1]
    return JSON.stringify({
      boxes: (hover ? [hover] : state.sel).map(box),
      label: label(last),
      count: state.sel.length
    })
  }

  // ---- extract ----

  function extract(): string {
    if (state.sel.length === 0) return JSON.stringify({ error: 'Nothing is selected' })
    const images: { key: string; url: string; alt: string }[] = []
    let nodes = 0

    function abs(u: string | null | undefined, allowMail = false): string {
      if (!u) return ''
      try {
        const url = new URL(u, document.baseURI)
        if (url.protocol === 'http:' || url.protocol === 'https:') return url.href
        if (allowMail && url.protocol === 'mailto:') return url.href
      } catch {
        // not an address
      }
      return ''
    }

    function bestSrc(img: any): string {
      const srcset = img.getAttribute('srcset') || ''
      let best = ''
      let bestWidth = -1
      for (const part of srcset.split(',')) {
        const [url, size] = part.trim().split(/\s+/)
        if (!url) continue
        const w =
          size && /w$/.test(size)
            ? parseInt(size, 10)
            : size && /x$/.test(size)
              ? parseFloat(size) * 1000
              : 0
        if (w > bestWidth) {
          best = url
          bestWidth = w
        }
      }
      return (
        img.currentSrc ||
        img.getAttribute('src') ||
        img.getAttribute('data-src') ||
        img.getAttribute('data-original') ||
        best
      )
    }

    function addImage(raw: string, alt: string): string {
      let url = abs(raw)
      if (!url && /^data:image\//i.test(raw) && raw.length < 12 * 1024 * 1024) url = raw
      if (!url || images.length >= args.maxImages) return ''
      const key = 'i' + images.length
      images.push({ key, url, alt })
      return 'cbclip:' + key
    }

    function cloneChildren(from: any, into: any): void {
      let list: any[] = []
      if (from.shadowRoot) {
        for (const kid of Array.from(from.shadowRoot.childNodes) as any[]) {
          if (kid.nodeType === 1 && tag(kid) === 'SLOT')
            list.push(...Array.from(kid.assignedNodes()))
          else list.push(kid)
        }
      } else if (tag(from) === 'SLOT') {
        list = Array.from(from.assignedNodes({ flatten: true }))
      } else {
        list = Array.from(from.childNodes)
      }
      for (const child of list) {
        const copy = cloneNode(child)
        if (copy) into.appendChild(copy)
      }
    }

    function cloneNode(node: any): any {
      if (++nodes > 50000) return null
      if (node.nodeType === 3) return document.createTextNode(node.textContent || '')
      if (node.nodeType !== 1) return null
      const name = tag(node)
      if (SKIP.has(name) || hidden(node)) return null

      if (name === 'IMG') {
        if (
          node.complete &&
          node.naturalWidth > 0 &&
          node.naturalWidth <= 2 &&
          node.naturalHeight <= 2
        )
          return null // tracking pixel
        const alt = (node.getAttribute('alt') || '').slice(0, 300)
        const src = addImage(bestSrc(node), alt)
        const img = document.createElement('img')
        if (src) img.setAttribute('src', src)
        img.setAttribute('alt', alt)
        if (!src) img.setAttribute('data-failed', '1')
        return img
      }

      if (name === 'VIDEO') {
        const video = document.createElement('video')
        const poster = addImage(node.getAttribute('poster') || '', 'Video')
        if (poster) video.setAttribute('poster', poster)
        const src =
          abs(node.currentSrc || node.getAttribute('src')) ||
          abs((node.querySelector('source') || {}).src)
        if (src) video.setAttribute('src', src)
        video.setAttribute('data-page', abs(location.href))
        const title = (node.getAttribute('title') || node.getAttribute('aria-label') || '').slice(
          0,
          200
        )
        if (title) video.setAttribute('title', title)
        return video
      }

      if (name === 'IFRAME') {
        const src = abs(node.getAttribute('src'))
        if (!src) return null
        const frame = document.createElement('iframe')
        frame.setAttribute('src', src)
        const title = (node.getAttribute('title') || '').slice(0, 200)
        if (title) frame.setAttribute('title', title)
        return frame
      }

      const copy = document.createElement(name.toLowerCase())
      if (name === 'A') {
        const href = abs(node.getAttribute('href'), true)
        if (href) copy.setAttribute('href', href)
      }
      for (const attr of ['colspan', 'rowspan', 'start', 'alt']) {
        const v = node.getAttribute(attr)
        if (v !== null && v.length < 20) copy.setAttribute(attr, v)
      }
      cloneChildren(node, copy)
      return copy
    }

    const ordered = state.sel
      .filter((el) => el.isConnected)
      .sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1))
    // An element inside another selected one is already part of it.
    const top = ordered.filter((el) => !ordered.some((other) => other !== el && other.contains(el)))
    const holder = document.createElement('div')
    for (const el of top) {
      const copy = cloneNode(el)
      if (copy) holder.appendChild(copy)
    }
    const html = holder.innerHTML
    if (html.length > args.maxHtml) return JSON.stringify({ error: 'The selection is too large' })
    return JSON.stringify({
      title: (document.title || '').slice(0, 500),
      url: location.href,
      html,
      images
    })
  }

  // ---- operations ----

  switch (args.op) {
    case 'hover':
      return answer(pickAt(args.fx, args.fy))
    case 'point': {
      const el = pickAt(args.fx, args.fy)
      if (!el) return answer(null)
      if (!args.add) state.sel = [el]
      else if (state.sel.includes(el)) state.sel = state.sel.filter((s) => s !== el)
      else state.sel.push(el)
      return answer(null)
    }
    case 'rect': {
      const x0 = Math.min(args.fx0, args.fx1) * vw
      const x1 = Math.max(args.fx0, args.fx1) * vw
      const y0 = Math.min(args.fy0, args.fy1) * vh
      const y1 = Math.max(args.fy0, args.fy1) * vh
      state.sel = collect(x0, y0, x1, y1)
      return answer(null)
    }
    case 'relation': {
      const last = state.sel[state.sel.length - 1]
      if (!last) return answer(null)
      let next: any = null
      if (args.to === 'parent') {
        const parent = last.parentElement
        if (parent && !isRoot(parent)) next = parent
      } else {
        next = Array.from(last.children).find((c: any) => !SKIP.has(tag(c)) && !hidden(c)) || null
      }
      if (next) {
        state.sel = state.sel.filter((s) => s !== last && !next.contains(s))
        state.sel.push(next)
      }
      return answer(null)
    }
    case 'scroll':
      window.scrollBy(args.dx, args.dy)
      return answer(null)
    case 'boxes':
      return answer(null)
    case 'clear':
      state.sel = []
      return answer(null)
    case 'extract':
      return extract()
  }
  return answer(null)
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** The source to run in the page: the function above, called with the (validated) step. */
export function pageScriptSource(op: PageOp): string {
  const args = { ...op, maxHtml: MAX_HTML_CHARS, maxImages: MAX_IMAGES }
  return `(${pageScript.toString()})(${JSON.stringify(args)})`
}
