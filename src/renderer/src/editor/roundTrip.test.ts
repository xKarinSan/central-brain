// @vitest-environment happy-dom
import { Editor, type JSONContent } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { fenceFor } from './CodeBlockNode'
import { baseExtensions } from './extensions'
import { normalizeHref } from './linkCard'
import { safeAlt } from './ImageNode'

/** Parses Markdown into the editor, then serializes it back. */
function roundTrip(markdown: string): string {
  const editor = new Editor({ extensions: baseExtensions(), content: markdown })
  const out = (
    editor.storage as unknown as { markdown: { getMarkdown: () => string } }
  ).markdown.getMarkdown()
  editor.destroy()
  // A table as the last block ends with a newline, as a text file should. Ignore that one.
  return out.replace(/\n$/, '')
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
  'two paragraphs': 'First.\n\nSecond.',
  'child page': '[IPC contracts](./0b2f3c1e-9a4d-4c6e-8f10-2d5b7a9c1e34/main.md)',
  'child pages between text':
    'Before.\n\n[Data model](./0b2f3c1e-9a4d-4c6e-8f10-2d5b7a9c1e34/main.md)\n\n[Packaging](./7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f/main.md)\n\nAfter.',
  'child page title with brackets':
    '[A \\[draft\\] page](./0b2f3c1e-9a4d-4c6e-8f10-2d5b7a9c1e34/main.md)',
  image: '![Screenshot](files/0b2f3c1e-9a4d-4c6e-8f10-2d5b7a9c1e34.png)',
  'image without alt text': '![](files/a.webp)',
  'image between paragraphs': 'Before.\n\n![Shot](files/a.png)\n\nAfter.',
  'two images in a row': '![A](files/a.png)\n\n![B](files/b.jpg)',
  'image alt with balanced brackets': '![a [1] b](files/a.png)',
  'code block': '```typescript\nconst a = 1\n```',
  'code block without language': '```\nplain text\n```',
  'code block with blank lines and markdown characters':
    '```python\ndef f():\n    return "*not bold* [x](y) # not a heading"\n\n\nprint(f())\n```',
  'code block between paragraphs': 'Before.\n\n```json\n{"a": 1}\n```\n\nAfter.',
  'mermaid block': '```mermaid\ngraph LR\n  Home --> NewNote\n```',
  'html in a code block is not parsed': '```html\n<u>x</u> <mark>y</mark>\n```',
  'code block with a nested fence': '````markdown\n```js\nx\n```\n````',
  table:
    '| Type | Format | Export |\n| --- | --- | --- |\n| Note | .md | Markdown, PDF |\n| Diagram | .excalidraw | .excalidraw, .png |',
  'table with one column': '| Name |\n| --- |\n| a |\n| b |',
  'table with empty cells': '| A | B |\n| --- | --- |\n|  | x |\n| y |  |',
  'table between paragraphs': 'Before.\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\nAfter.',
  'table with marks in cells':
    '| Name | Notes |\n| --- | --- |\n| **bold** | `code` and *italic* |\n| [link](https://a.com) | ~~gone~~ |',
  'table with an escaped pipe': '| A | B |\n| --- | --- |\n| a \\| b | c |',
  'table with a line break in a cell': '| A | B |\n| --- | --- |\n| one<br>two | c |',
  'two tables': '| A |\n| --- |\n| 1 |\n\n| B |\n| --- |\n| 2 |',
  'link preview': 'https://electronjs.org/docs',
  'link preview with a query and fragment': 'https://example.com/p?q=1&r=2#top',
  'link preview between paragraphs': 'Before.\n\nhttps://electronjs.org\n\nAfter.',
  'a link followed by its card':
    'See the [Electron docs](https://electronjs.org).\n\nhttps://electronjs.org',
  'two cards in a row': 'https://a.com/one\n\nhttps://b.com/two',
  'a paragraph with text and a url stays a paragraph': 'Docs: https://electronjs.org',
  'a link whose text is not its url stays a link': '[Electron](https://electronjs.org)',
  'a url in a list item stays text': '- https://a.com/x\n- https://b.com/y',
  'a url in a table cell stays text': '| A |\n| --- |\n| https://a.com/x |',
  diagram: '[Flow](diagram:c3e1b5f4-7d9a-4e3c-9f40-2d8bab6c3001)',
  'diagram between paragraphs':
    'Before.\n\n[Flow](diagram:c3e1b5f4-7d9a-4e3c-9f40-2d8bab6c3001)\n\nAfter.',
  'diagram title with brackets':
    '[A \\[draft\\] flow](diagram:c3e1b5f4-7d9a-4e3c-9f40-2d8bab6c3001)',
  'diagram link inside a code fence':
    '```\n[Flow](diagram:c3e1b5f4-7d9a-4e3c-9f40-2d8bab6c3001)\n```',
  video: 'https://youtu.be/dQw4w9WgXcQ',
  'video with a start time': 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=754',
  'video between paragraphs': 'Before.\n\nhttps://youtu.be/dQw4w9WgXcQ\n\nAfter.',
  'video with its notes and a snapshot':
    'https://youtu.be/dQw4w9WgXcQ\n\n[0:05](https://youtu.be/dQw4w9WgXcQ?t=5)\n\n![Video snapshot 0:05](files/a.png)\n\n[1:02](https://youtu.be/dQw4w9WgXcQ?t=62) a note',
  'a youtube url in a list item stays text': '- https://youtu.be/dQw4w9WgXcQ',
  'table of contents': '[TOC]',
  'table of contents between blocks': '# One\n\n[TOC]\n\n## Two',
  'table of contents inside a toggle': '<details><summary>Title</summary>\n\n[TOC]\n\n</details>',
  toggle: '<details><summary>Title</summary>\n\nInside.\n\n</details>',
  'toggle with two blocks': '<details><summary>Title</summary>\n\nOne.\n\n## Two\n\n</details>',
  'toggle with a list and a code block':
    '<details><summary>Title</summary>\n\n- a\n- b\n\n```ts\nconst x = 1\n```\n\n</details>',
  'toggle between paragraphs':
    'Before.\n\n<details><summary>Title</summary>\n\nInside.\n\n</details>\n\nAfter.',
  'empty toggle': '<details><summary>Title</summary>\n\n</details>',
  'toggle with an empty title': '<details><summary></summary>\n\nInside.\n\n</details>',
  'toggle title with characters that need escaping':
    '<details><summary>a &lt; b &amp; c</summary>\n\nInside.\n\n</details>',
  'toggle inside a toggle':
    '<details><summary>Outer</summary>\n\n<details><summary>Inner</summary>\n\nDeep.\n\n</details>\n\n</details>',
  'two toggles in a row':
    '<details><summary>One</summary>\n\nA.\n\n</details>\n\n<details><summary>Two</summary>\n\nB.\n\n</details>'
}

describe('markdown round trip', () => {
  for (const [name, markdown] of Object.entries(cases)) {
    it(name, () => {
      expect(roundTrip(markdown)).toBe(markdown)
    })
  }

  it('keeps a diagram link as one atom node holding the id and title', () => {
    const editor = new Editor({
      extensions: baseExtensions(),
      content: '[Flow](diagram:c3e1b5f4-7d9a-4e3c-9f40-2d8bab6c3001)'
    })
    const first = editor.getJSON().content?.[0]
    editor.destroy()
    expect(first?.type).toBe('diagramBlock')
    expect(first?.attrs).toEqual({ id: 'c3e1b5f4-7d9a-4e3c-9f40-2d8bab6c3001', title: 'Flow' })
  })

  it('a diagram link inside a list item stays text', () => {
    const editor = new Editor({
      extensions: baseExtensions(),
      content: '- [Flow](diagram:c3e1b5f4-7d9a-4e3c-9f40-2d8bab6c3001)'
    })
    const json = JSON.stringify(editor.getJSON())
    editor.destroy()
    expect(json).not.toContain('diagramBlock')
  })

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

  it('reads the language of a fence, and keeps the code as one text node', () => {
    const editor = new Editor({
      extensions: baseExtensions(),
      content: '```mermaid\ngraph LR\n  A --> B\n```'
    })
    const node = editor.getJSON().content?.[0]
    editor.destroy()
    expect(node).toMatchObject({ type: 'codeBlock', attrs: { language: 'mermaid' } })
    expect((node?.content?.[0] as { text?: string }).text).toBe('graph LR\n  A --> B')
  })

  it('is idempotent after the first pass', () => {
    for (const markdown of Object.values(cases)) {
      const once = roundTrip(markdown)
      expect(roundTrip(once)).toBe(once)
    }
  })
})

describe('fenceFor', () => {
  it('uses three backticks unless the code has a fence', () => {
    expect(fenceFor('const a = 1')).toBe('```')
    expect(fenceFor('uses `inline` and ``double``')).toBe('```')
    expect(fenceFor('```js\nx\n```')).toBe('````')
    expect(fenceFor('`````five`````')).toBe('``````')
  })
})

describe('safeAlt', () => {
  it('keeps balanced brackets and turns unbalanced ones into parentheses', () => {
    expect(safeAlt('a [1] b')).toBe('a [1] b')
    expect(safeAlt('a [ b')).toBe('a ( b')
    expect(safeAlt('a ] b')).toBe('a ) b')
    expect(safeAlt('][')).toBe(')(')
  })

  it('removes backslashes and line breaks, which would change the Markdown', () => {
    expect(safeAlt('a\\b\nc')).toBe('a/b c')
  })

  it('writes an unbalanced alt so it parses back as an image', () => {
    const editor = new Editor({
      extensions: baseExtensions(),
      content: {
        type: 'doc',
        content: [{ type: 'image', attrs: { src: 'files/a.png', alt: 'a [ b' } }]
      }
    })
    const markdown = (
      editor.storage as unknown as { markdown: { getMarkdown: () => string } }
    ).markdown.getMarkdown()
    editor.destroy()
    expect(markdown).toBe('![a ( b](files/a.png)')
    expect(roundTrip(markdown)).toBe(markdown)
  })
})

describe('inserted tables', () => {
  it('a 4 x 3 table has a header row and is written as GFM with three columns', () => {
    const editor = new Editor({ extensions: baseExtensions(), content: '' })
    editor.chain().insertTable({ rows: 4, cols: 3, withHeaderRow: true }).run()
    const first: JSONContent | undefined = editor.getJSON().content?.[0]
    const markdown = (
      editor.storage as unknown as { markdown: { getMarkdown: () => string } }
    ).markdown.getMarkdown()
    editor.destroy()
    expect(first?.type).toBe('table')
    expect(first?.content).toHaveLength(4)
    expect(first?.content?.[0].content?.every((c) => c.type === 'tableHeader')).toBe(true)
    const lines = markdown.trim().split('\n')
    expect(lines).toHaveLength(5) // header, delimiter, 3 body rows
    expect(lines[1]).toBe('| --- | --- | --- |')
    expect(lines.every((l) => l.split('|').length === 5)).toBe(true)
  })

  it('a table in a note keeps working after a round trip with edited cell text', () => {
    const md = '| A | B |\n| --- | --- |\n| 1 | 2 |'
    const editor = new Editor({ extensions: baseExtensions(), content: md })
    editor.commands.setTextSelection(editor.state.doc.content.size - 3)
    editor.commands.insertContent('x')
    const out = (
      editor.storage as unknown as { markdown: { getMarkdown: () => string } }
    ).markdown.getMarkdown()
    editor.destroy()
    expect(out).toContain('| 1 | 2x |')
    expect(roundTrip(out)).toBe(out.replace(/\n$/, ''))
  })
})

describe('link preview cards', () => {
  const nodeOf = (md: string): JSONContent | undefined => {
    const editor = new Editor({ extensions: baseExtensions(), content: md })
    const first = editor.getJSON().content?.[0]
    editor.destroy()
    return first
  }

  it('a paragraph with only a url is a card node holding that url', () => {
    expect(nodeOf('https://electronjs.org/docs')).toMatchObject({
      type: 'linkPreview',
      attrs: { url: 'https://electronjs.org/docs' }
    })
  })

  it('the autolink forms of a lone url also become cards, written back as a bare url', () => {
    for (const md of [
      '<https://electronjs.org>',
      '[https://electronjs.org](https://electronjs.org)'
    ]) {
      expect(nodeOf(md)).toMatchObject({
        type: 'linkPreview',
        attrs: { url: 'https://electronjs.org' }
      })
      expect(roundTrip(md)).toBe('https://electronjs.org')
    }
  })

  it('text, a differently named link and a non-web address are not cards', () => {
    expect(nodeOf('Docs: https://electronjs.org')?.type).toBe('paragraph')
    expect(nodeOf('[Electron](https://electronjs.org)')?.type).toBe('paragraph')
    expect(nodeOf('mailto:someone@example.com')?.type).toBe('paragraph')
    expect(nodeOf('ftp://example.com/file')?.type).toBe('paragraph')
  })

  it('a child page link is still a child page, not a card', () => {
    expect(nodeOf('[Page](./0b2f3c1e-9a4d-4c6e-8f10-2d5b7a9c1e34/main.md)')?.type).toBe('childPage')
  })
})

describe('normalizeHref', () => {
  it('adds https to a bare domain and leaves real schemes alone', () => {
    expect(normalizeHref('electronjs.org')).toBe('https://electronjs.org')
    expect(normalizeHref('  www.example.com/path?q=1 ')).toBe('https://www.example.com/path?q=1')
    expect(normalizeHref('http://example.com')).toBe('http://example.com')
    expect(normalizeHref('mailto:a@b.co')).toBe('mailto:a@b.co')
    expect(normalizeHref('')).toBe('')
    expect(normalizeHref('   ')).toBe('')
  })
})
