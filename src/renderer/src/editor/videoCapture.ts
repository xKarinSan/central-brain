import type { JSONContent } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { formatTimestamp, parseYouTube, timestampUrl, type YouTubeRef } from './videoUrl'

function stamp(id: string, seconds: number): JSONContent {
  return {
    type: 'text',
    text: formatTimestamp(seconds),
    marks: [{ type: 'link', attrs: { href: timestampUrl(id, seconds) } }]
  }
}

/**
 * The blocks for a note written at a time: a paragraph with the timestamp as a link and the first
 * line of the text beside it, then one paragraph for each further line.
 */
export function noteBlocks(id: string, seconds: number, text: string): JSONContent[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  const [first = '', ...rest] = lines
  const head: JSONContent[] = [stamp(id, seconds)]
  if (first) head.push({ type: 'text', text: ` ${first}` })
  return [
    { type: 'paragraph', content: head },
    ...rest.map((line): JSONContent => ({
      type: 'paragraph',
      content: [{ type: 'text', text: line }]
    }))
  ]
}

/** The blocks for a snapshot: the timestamp line, then the image. */
export function snapshotBlocks(id: string, seconds: number, src: string): JSONContent[] {
  return [
    { type: 'paragraph', content: [stamp(id, seconds)] },
    { type: 'image', attrs: { src, alt: `Video snapshot ${formatTimestamp(seconds)}` } }
  ]
}

/**
 * The video and moment a snapshot came from: the paragraph just above an image that holds only a
 * timestamp link. Null for any other image.
 */
export function snapshotSource(doc: PMNode, pos: number): YouTubeRef | null {
  const above = doc.resolve(pos).nodeBefore
  if (!above || above.type.name !== 'paragraph' || above.childCount !== 1) return null
  const text = above.firstChild
  const href = text?.marks.find((m) => m.type.name === 'link')?.attrs.href
  return typeof href === 'string' ? parseYouTube(href) : null
}
