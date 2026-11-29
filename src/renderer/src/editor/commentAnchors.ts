import type { Node as PmNode } from '@tiptap/pm/model'
import type { CommentAnchor } from '@shared/api'

/** How much text on each side of a comment's text is kept to tell repeats of the same words apart. */
export const CONTEXT = 30
/** The longest text a comment can be attached to. */
export const MAX_QUOTE = 2000

/** A run of characters in the flattened text and the document positions it came from. */
interface Segment {
  offset: number
  pos: number
  length: number
}

/**
 * The page as one string, with a line break between blocks, and where each piece of it sits in the
 * document. Comments are found again by searching this text, since the Markdown file holds no
 * comment marks, and positions in the document change as you edit.
 */
export interface TextIndex {
  text: string
  segments: Segment[]
}

export function indexText(doc: PmNode): TextIndex {
  let text = ''
  const segments: Segment[] = []
  doc.descendants((node, pos) => {
    if (node.isTextblock) {
      if (text) text += '\n'
      return true
    }
    if (node.isText) {
      segments.push({ offset: text.length, pos, length: node.nodeSize })
      text += node.text ?? ''
      return false
    }
    if (node.isLeaf && node.isInline) {
      segments.push({ offset: text.length, pos, length: node.nodeSize })
      text += '\n' // a line break inside a block
      return false
    }
    return true
  })
  return { text, segments }
}

/** The offset of the first character at or after document position `pos`. */
function startOffset(index: TextIndex, pos: number): number {
  for (const s of index.segments) {
    if (s.pos + s.length > pos) return s.offset + Math.max(0, pos - s.pos)
  }
  return index.text.length
}

/** The offset just after the last character before document position `pos`. */
function endOffset(index: TextIndex, pos: number): number {
  let result = 0
  for (const s of index.segments) {
    if (s.pos >= pos) break
    result = s.offset + Math.min(s.length, pos - s.pos)
  }
  return result
}

/** The document position of a character offset, for the start of a range. */
function startPos(index: TextIndex, offset: number): number | null {
  for (const s of index.segments) {
    if (s.offset + s.length > offset) return s.pos + Math.max(0, offset - s.offset)
  }
  return null
}

/** The document position just after the character before `offset`, for the end of a range. */
function endPos(index: TextIndex, offset: number): number | null {
  let result: number | null = null
  for (const s of index.segments) {
    if (s.offset >= offset) break
    result = s.pos + Math.min(s.length, offset - s.offset)
  }
  return result
}

/**
 * What to store for the text between `from` and `to`, or null when there is nothing to attach a
 * comment to (no text, only spaces, or more than MAX_QUOTE characters).
 */
export function captureAnchor(doc: PmNode, from: number, to: number): CommentAnchor | null {
  const index = indexText(doc)
  const a = startOffset(index, from)
  const b = endOffset(index, to)
  const quote = index.text.slice(a, b)
  if (b <= a || !quote.trim() || quote.length > MAX_QUOTE) return null
  return {
    quote,
    prefix: index.text.slice(Math.max(0, a - CONTEXT), a),
    suffix: index.text.slice(b, b + CONTEXT)
  }
}

const commonSuffix = (a: string, b: string): number => {
  let n = 0
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++
  return n
}
const commonPrefix = (a: string, b: string): number => {
  let n = 0
  while (n < a.length && n < b.length && a[n] === b[n]) n++
  return n
}

/**
 * Where an anchor's text is in the document now, or null when it is gone. When the same words
 * appear more than once, the one whose surroundings match the stored context best wins (the
 * earlier one on a tie).
 */
export function locateAnchor(
  doc: PmNode,
  anchor: CommentAnchor,
  index: TextIndex = indexText(doc)
): { from: number; to: number } | null {
  const { text } = index
  let best = -1
  let bestScore = -1
  for (let at = text.indexOf(anchor.quote); at !== -1; at = text.indexOf(anchor.quote, at + 1)) {
    const score =
      commonSuffix(text.slice(Math.max(0, at - CONTEXT), at), anchor.prefix) +
      commonPrefix(text.slice(at + anchor.quote.length), anchor.suffix)
    if (score > bestScore) {
      best = at
      bestScore = score
    }
  }
  if (best < 0) return null
  const from = startPos(index, best)
  const to = endPos(index, best + anchor.quote.length)
  return from !== null && to !== null && to > from ? { from, to } : null
}
