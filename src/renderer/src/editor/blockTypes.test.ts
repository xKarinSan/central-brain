// @vitest-environment happy-dom
import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import {
  currentKind,
  deleteBlock,
  duplicateBlock,
  isConvertible,
  turnInto,
  type BlockKind
} from './blockTypes'
import { baseExtensions } from './extensions'

const markdown = (editor: Editor): string =>
  (editor.storage as unknown as { markdown: { getMarkdown: () => string } }).markdown.getMarkdown()

/** Turns the block at `pos` in `md` into `kind` and returns the Markdown. */
function convert(md: string, kind: BlockKind, pos = 0): string {
  const editor = new Editor({ extensions: baseExtensions(), content: md })
  turnInto(editor, kind, pos)
  const out = markdown(editor)
  editor.destroy()
  return out
}

describe('turnInto (block at a position)', () => {
  it('turns a paragraph into each type, keeping the text', () => {
    expect(convert('Hello', 'h1')).toBe('# Hello')
    expect(convert('Hello', 'h2')).toBe('## Hello')
    expect(convert('Hello', 'h3')).toBe('### Hello')
    expect(convert('Hello', 'bullet')).toBe('- Hello')
    expect(convert('Hello', 'ordered')).toBe('1. Hello')
    expect(convert('Hello', 'quote')).toBe('> Hello')
    expect(convert('Hello', 'code')).toBe('```\nHello\n```')
  })

  it('turns a heading back into text', () => {
    expect(convert('## Hello', 'text')).toBe('Hello')
  })

  it('turns a list item into a heading and into the other kind of list', () => {
    expect(convert('- Hello', 'h1', 1)).toBe('# Hello')
    expect(convert('- Hello', 'ordered', 1)).toBe('1. Hello')
  })

  it('turns a quote and a code block into text', () => {
    expect(convert('> Hello', 'text')).toBe('Hello')
    expect(convert('```\nHello\n```', 'text')).toBe('Hello')
  })

  it('turns text into a toggle titled with that text', () => {
    expect(convert('Hello', 'toggle')).toBe('<details><summary>Hello</summary>\n\n</details>')
    expect(convert('## Hello', 'toggle')).toBe('<details><summary>Hello</summary>\n\n</details>')
  })

  it('does not make a toggle inside a table cell', () => {
    const md = '| A |\n| --- |\n| 1 |'
    const editor = new Editor({ extensions: baseExtensions(), content: md })
    editor.commands.focus('end')
    const before = markdown(editor)
    turnInto(editor, 'toggle')
    expect(markdown(editor)).toBe(before)
    editor.destroy()
  })

  it('only changes the block asked for', () => {
    // "One" is at 0 and takes 5 positions, so "Two" starts at 5.
    expect(convert('One\n\nTwo', 'h2', 5)).toBe('One\n\n## Two')
  })

  it('keeps inline marks', () => {
    expect(convert('a **bold** word', 'h2')).toBe('## a **bold** word')
  })

  it('leaves blocks that cannot change type alone', () => {
    const md = '| A |\n| --- |\n| 1 |'
    const editor = new Editor({ extensions: baseExtensions(), content: md })
    const before = markdown(editor)
    turnInto(editor, 'h1', 0)
    expect(markdown(editor)).toBe(before)
    expect(isConvertible(editor.state.doc.nodeAt(0))).toBe(false)
    editor.destroy()
  })
})

describe('currentKind', () => {
  it('reports the block type at the cursor', () => {
    const cases: Array<[string, BlockKind]> = [
      ['Hello', 'text'],
      ['# Hello', 'h1'],
      ['### Hello', 'h3'],
      ['- Hello', 'bullet'],
      ['1. Hello', 'ordered'],
      ['> Hello', 'quote'],
      ['```\nHello\n```', 'code']
    ]
    for (const [md, kind] of cases) {
      const editor = new Editor({ extensions: baseExtensions(), content: md })
      editor.commands.focus('end')
      expect(currentKind(editor)).toBe(kind)
      editor.destroy()
    }
  })
})

describe('duplicateBlock and deleteBlock', () => {
  it('duplicates a block just after itself', () => {
    const editor = new Editor({ extensions: baseExtensions(), content: 'One\n\nTwo' })
    duplicateBlock(editor, 0)
    expect(markdown(editor)).toBe('One\n\nOne\n\nTwo')
    editor.destroy()
  })

  it('does not duplicate a child page', () => {
    const md = '[Page](./0b2f3c1e-9a4d-4c6e-8f10-2d5b7a9c1e34/main.md)'
    const editor = new Editor({ extensions: baseExtensions(), content: md })
    duplicateBlock(editor, 0)
    expect(markdown(editor)).toBe(md)
    editor.destroy()
  })

  it('deletes a block, and the last item of a list takes the list with it', () => {
    const editor = new Editor({ extensions: baseExtensions(), content: 'One\n\nTwo' })
    deleteBlock(editor, 0)
    expect(markdown(editor)).toBe('Two')
    editor.destroy()

    const list = new Editor({ extensions: baseExtensions(), content: 'Intro\n\n- only' })
    // The list starts at 7 (after "Intro"), and its single item at 8.
    deleteBlock(list, 8)
    expect(markdown(list)).toBe('Intro')
    list.destroy()
  })
})
