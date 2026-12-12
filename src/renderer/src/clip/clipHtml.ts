import { parseYouTube } from '../../../shared/youtube'

/** What the pre-pass needs to know about the images of a clip. */
export interface ClipImages {
  /** The stored `files/<name>` path by what the `<img>` carried (`cbclip:i0`, a data or web address). */
  paths: ReadonlyMap<string, string | null>
  /** The web address an image came from, by the same key, for a link when it could not be kept. */
  urls?: ReadonlyMap<string, string>
}

export interface ClipSource {
  title: string
  url: string
}

export const MAX_CLIP_HTML = 4 * 1024 * 1024

const DROP = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'canvas',
  'input',
  'select',
  'textarea',
  'button',
  'link',
  'meta',
  'head',
  'object',
  'embed',
  'source',
  'track',
  'dialog'
])
const KEEP_ATTRS = new Set(['href', 'colspan', 'rowspan', 'start', 'alt'])

const isWeb = (url: string): boolean => /^https?:\/\//i.test(url)
const isLinkable = (url: string): boolean => /^(https?:\/\/|mailto:)/i.test(url)

/**
 * Prepares the HTML of captured or pasted web content for the note editor: only what a note can
 * hold is kept, YouTube embeds become video-block addresses, other videos and frames become a
 * poster and a link, images the clip stored become `files/` paths (the others a link), unsafe links
 * lose their address, and a "Source" line is put first. The HTML is parsed with `DOMParser`, so
 * nothing in it runs or loads.
 */
export function prepareClipHtml(html: string, source: ClipSource, images: ClipImages): string {
  const doc = new DOMParser().parseFromString(html.slice(0, MAX_CLIP_HTML), 'text/html')
  const out = doc.createElement('div')

  const link = (href: string, text: string): HTMLElement => {
    const p = doc.createElement('p')
    if (isLinkable(href)) {
      const a = doc.createElement('a')
      a.setAttribute('href', href)
      a.textContent = text
      p.appendChild(a)
    } else p.textContent = text
    return p
  }

  /** An image as a picture the note can hold, or a link / text when it was not kept. */
  const image = (src: string, alt: string): HTMLElement | null => {
    const path = images.paths.get(src)
    if (path) {
      const img = doc.createElement('img')
      img.setAttribute('src', path)
      img.setAttribute('alt', alt)
      return img
    }
    const web = images.urls?.get(src) ?? (isWeb(src) ? src : '')
    if (!web && !alt) return null
    return link(web, alt ? `Image: ${alt}` : 'Image')
  }

  function copy(node: Node, into: Node): void {
    if (node.nodeType === 3) {
      into.appendChild(doc.createTextNode(node.textContent ?? ''))
      return
    }
    if (node.nodeType !== 1) return
    const el = node as Element
    const name = el.tagName.toLowerCase()
    if (DROP.has(name) || el.hasAttribute('hidden')) return

    if (name === 'img') {
      const made = image(el.getAttribute('src') ?? '', el.getAttribute('alt') ?? '')
      if (made) into.appendChild(made)
      return
    }

    if (name === 'iframe') {
      const src = el.getAttribute('src') ?? ''
      const yt = parseYouTube(src)
      if (yt) {
        const p = doc.createElement('p')
        p.textContent = `https://youtu.be/${yt.id}${yt.start > 0 ? `?t=${yt.start}` : ''}`
        into.appendChild(p)
      } else if (isWeb(src)) {
        into.appendChild(link(src, el.getAttribute('title') || src))
      }
      return
    }

    if (name === 'video') {
      const poster = el.getAttribute('poster')
      if (poster) {
        const made = image(poster, el.getAttribute('title') ?? 'Video')
        if (made && made.tagName.toLowerCase() === 'img') into.appendChild(made)
      }
      const target = el.getAttribute('src') || el.getAttribute('data-page') || ''
      const title = el.getAttribute('title')
      into.appendChild(link(target, title ? `Video: ${title}` : 'Video'))
      return
    }

    if (name === 'a') {
      const href = el.getAttribute('href') ?? ''
      if (isLinkable(href)) {
        const a = doc.createElement('a')
        a.setAttribute('href', href)
        for (const child of Array.from(el.childNodes)) copy(child, a)
        into.appendChild(a)
      } else for (const child of Array.from(el.childNodes)) copy(child, into)
      return
    }

    const next = doc.createElement(name)
    for (const attr of KEEP_ATTRS) {
      const value = el.getAttribute(attr)
      if (value !== null && value.length < 20) next.setAttribute(attr, value)
    }
    for (const child of Array.from(el.childNodes)) copy(child, next)
    into.appendChild(next)
  }

  const head = doc.createElement('p')
  head.appendChild(doc.createTextNode('Source: '))
  if (isLinkable(source.url)) {
    const a = doc.createElement('a')
    a.setAttribute('href', source.url)
    a.textContent = source.title.trim() || source.url
    head.appendChild(a)
  } else head.appendChild(doc.createTextNode(source.title.trim() || source.url))
  out.appendChild(head)

  for (const child of Array.from(doc.body.childNodes)) copy(child, out)
  return out.innerHTML
}
