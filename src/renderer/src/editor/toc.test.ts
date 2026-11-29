// @vitest-environment happy-dom
import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { baseExtensions } from './extensions'
import { collectHeadings } from './toc'

function load(md: string): Editor {
  return new Editor({ extensions: baseExtensions(), content: md })
}

const types = (editor: Editor): string[] => editor.getJSON().content?.map((n) => n.type ?? '') ?? []

describe('[TOC] block', () => {
  it('a paragraph holding only [TOC] is a table of contents node', () => {
    const editor = load('[TOC]')
    expect(types(editor)).toEqual(['tableOfContents'])
    editor.destroy()
  })

  it('[TOC] among other text, in a list item or in a table cell stays text', () => {
    for (const md of ['See [TOC] here', '- [TOC]', '| A |\n| --- |\n| [TOC] |']) {
      const editor = load(md)
      expect(JSON.stringify(editor.getJSON())).not.toContain('tableOfContents')
      editor.destroy()
    }
  })

  it('can be inserted with the insertContent command', () => {
    const editor = load('# One')
    editor.commands.insertContentAt(editor.state.doc.content.size, { type: 'tableOfContents' })
    expect(types(editor)).toContain('tableOfContents')
    editor.destroy()
  })
})

describe('collectHeadings', () => {
  it('lists H1 to H3 in order with their level, text and position', () => {
    const editor = load('# One\n\ntext\n\n## Two\n\n### Three')
    const entries = collectHeadings(editor.state.doc)
    expect(entries.map((e) => [e.level, e.text])).toEqual([
      [1, 'One'],
      [2, 'Two'],
      [3, 'Three']
    ])
    expect(editor.state.doc.nodeAt(entries[1].pos)?.textContent).toBe('Two')
    editor.destroy()
  })

  it('skips deeper headings and empty ones', () => {
    const editor = load('#### Four\n\n## ')
    expect(collectHeadings(editor.state.doc)).toEqual([])
    editor.destroy()
  })

  it('finds headings inside a toggle', () => {
    const editor = load('<details><summary>T</summary>\n\n## Inside\n\n</details>')
    expect(collectHeadings(editor.state.doc).map((e) => e.text)).toEqual(['Inside'])
    editor.destroy()
  })
})
