// @vitest-environment happy-dom
import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { baseExtensions } from './extensions'

/** Parses Markdown into the editor, then serializes it back. */
function roundTrip(markdown: string): string {
  const editor = new Editor({ extensions: baseExtensions(), content: markdown })
  const out = (
    editor.storage as unknown as { markdown: { getMarkdown: () => string } }
  ).markdown.getMarkdown()
  editor.destroy()
  return out
}

/** A document is stable when parse and serialize reproduce it exactly. */
const cases: Record<string, string> = {
  paragraph: 'Just some text.',
  'heading 1': '# Title',
  'heading 2': '## Section',
  'heading 3': '### Sub',
  bold: 'a **bold** word',
  italic: 'an *italic* word',
  strikethrough: 'a ~~struck~~ word',
  underline: 'an <u>underlined</u> word',
  highlight: 'a <mark>highlighted</mark> word',
  'inline code': 'some `code` here',
  link: 'see [Electron](https://electronjs.org) docs',
  'bullet list': '- one\n- two\n- three',
  'numbered list': '1. one\n2. two\n3. three',
  'nested bullets': '- Pages\n  - md\n  - excalidraw\n- Other',
  'mixed nesting': '1. First\n   - inner\n2. Second',
  'marks combined': '**bold *and italic*** and ~~gone~~',
  'two paragraphs': 'First.\n\nSecond.'
}

describe('markdown round trip', () => {
  for (const [name, markdown] of Object.entries(cases)) {
    it(name, () => {
      expect(roundTrip(markdown)).toBe(markdown)
    })
  }

  it('keeps a child page as one atom node, not a link', () => {
    const editor = new Editor({
      extensions: baseExtensions(),
      content: '[Data model](./0b2f3c1e-9a4d-4c6e-8f10-2d5b7a9c1e34/main.md)'
    })
    const node = editor.getJSON().content?.[0]
    editor.destroy()
    expect(node?.type).toBe('childPage')
    expect(node?.attrs).toMatchObject({
      id: '0b2f3c1e-9a4d-4c6e-8f10-2d5b7a9c1e34',
      title: 'Data model'
    })
  })

  it('leaves ordinary links alone, even to other .md files', () => {
    for (const md of [
      '[a](./notes/main.md)',
      'text [Data](./0b2f3c1e-9a4d-4c6e-8f10-2d5b7a9c1e34/main.md) more'
    ]) {
      expect(roundTrip(md)).toBe(md)
    }
  })

  it('parses an image into a block node with a relative src', () => {
    const editor = new Editor({ extensions: baseExtensions(), content: '![Shot](files/a.png)' })
    const doc = editor.getJSON().content
    editor.destroy()
    expect(doc).toHaveLength(1)
    expect(doc?.[0]).toMatchObject({ type: 'image', attrs: { src: 'files/a.png', alt: 'Shot' } })
  })

  it('is idempotent after the first pass', () => {
    for (const markdown of Object.values(cases)) {
      const once = roundTrip(markdown)
      expect(roundTrip(once)).toBe(once)
    }
  })
})
