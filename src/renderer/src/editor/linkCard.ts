import type { Editor } from '@tiptap/core'
import type { Node as PmNode } from '@tiptap/pm/model'
import { fetchPreview } from '../lib/linkPreviewClient'

/** Adds `https://` to something typed like a domain, so "electronjs.org" works as a link. */
export function normalizeHref(input: string): string {
  const text = input.trim()
  if (!text) return ''
  if (/^[a-z][a-z0-9+.-]*:/i.test(text)) return text // already has a scheme (https:, mailto:, ...)
  return /^[^\s/]+\.[^\s/]+/.test(text) ? `https://${text}` : text
}

/**
 * The position just after the first block that has a link to `href` and is not already followed by
 * that link's card, or null. Searching again after the fetch finishes keeps this correct when the
 * user has kept typing in the meantime.
 */
export function findCardPosition(doc: PmNode, href: string): number | null {
  let found: number | null = null
  doc.descendants((node, pos) => {
    if (found !== null) return false
    if (!node.isTextblock) return true
    let linked = false
    node.forEach((child) => {
      if (child.marks.some((m) => m.type.name === 'link' && m.attrs.href === href)) linked = true
    })
    if (linked) {
      const end = pos + node.nodeSize
      const next = doc.resolve(end).nodeAfter
      if (!(next?.type.name === 'linkPreview' && next.attrs.url === href)) found = end
    }
    return false // never look inside a text block
  })
  return found
}

/**
 * Inserts a preview card after the paragraph holding a new web link, if the page has a preview.
 * Does nothing (the link stays a plain link) for other schemes, when offline, when the page has no
 * Open Graph data, or where a card cannot go, such as inside a table cell.
 */
export async function addPreviewCard(editor: Editor, href: string): Promise<void> {
  if (!/^https?:\/\//i.test(href)) return
  const preview = await fetchPreview(href)
  if (!preview || editor.isDestroyed) return
  const pos = findCardPosition(editor.state.doc, href)
  const type = editor.schema.nodes.linkPreview
  if (pos === null || !type) return
  const $pos = editor.state.doc.resolve(pos)
  if (!$pos.parent.canReplaceWith($pos.index(), $pos.index(), type)) return
  editor.view.dispatch(editor.state.tr.insert(pos, type.create({ url: href })))
}
