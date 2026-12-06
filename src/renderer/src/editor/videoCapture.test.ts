// @vitest-environment happy-dom
import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { baseExtensions } from './extensions'
import { noteBlocks, snapshotBlocks, snapshotSource } from './videoCapture'

const ID = 'dQw4w9WgXcQ'

function markdownOf(content: unknown): string {
  const editor = new Editor({ extensions: baseExtensions(), content: content as never })
  const out = (
    editor.storage as unknown as { markdown: { getMarkdown: () => string } }
  ).markdown.getMarkdown()
  editor.destroy()
  return out
}

describe('noteBlocks', () => {
  it('writes the timestamp as a link with the text beside it', () => {
    expect(markdownOf({ type: 'doc', content: noteBlocks(ID, 754, 'Key point') })).toBe(
      `[12:34](https://youtu.be/${ID}?t=754) Key point`
    )
  })
  it('puts each further line in its own paragraph and drops blank ones', () => {
    expect(markdownOf({ type: 'doc', content: noteBlocks(ID, 5, 'one\n\n two \nthree') })).toBe(
      `[0:05](https://youtu.be/${ID}?t=5) one\n\ntwo\n\nthree`
    )
  })
})

describe('snapshotBlocks', () => {
  it('is a timestamp line and an image', () => {
    expect(markdownOf({ type: 'doc', content: snapshotBlocks(ID, 3723, 'files/a.png') })).toBe(
      `[1:02:03](https://youtu.be/${ID}?t=3723)\n\n![Video snapshot 1:02:03](files/a.png)`
    )
  })
})

describe('snapshotSource', () => {
  const make = (content: unknown): Editor =>
    new Editor({ extensions: baseExtensions(), content: content as never })

  it('finds the video and time above a snapshot image', () => {
    const editor = make({ type: 'doc', content: snapshotBlocks(ID, 754, 'files/a.png') })
    const imagePos = editor.state.doc.firstChild!.nodeSize
    expect(snapshotSource(editor.state.doc, imagePos)).toEqual({ id: ID, start: 754 })
    editor.destroy()
  })
  it('is null for an image with no timestamp above it', () => {
    const editor = make({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'plain' }] },
        { type: 'image', attrs: { src: 'files/a.png' } }
      ]
    })
    const imagePos = editor.state.doc.firstChild!.nodeSize
    expect(snapshotSource(editor.state.doc, imagePos)).toBeNull()
    editor.destroy()
  })
})
