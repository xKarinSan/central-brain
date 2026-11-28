// @vitest-environment happy-dom
import { Editor, type JSONContent } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { isListItemSlice, moveBlocks } from './blockDrop'
import { baseExtensions } from './extensions'

const ID = '0b2f3c1e-9a4d-4c6e-8f10-2d5b7a9c1e34'

function editorWith(markdown: string): Editor {
  return new Editor({ extensions: baseExtensions(), content: markdown })
}

/** What the page looks like, top to bottom: one entry per top-level block. */
function outline(editor: Editor): string[] {
  const blocks: JSONContent[] = editor.getJSON().content ?? []
  return blocks.map((node) => {
    if (node.type === 'bulletList')
      return `ul(${(node.content ?? []).map((li) => (JSON.stringify(li).includes('"image"') ? 'li+image' : 'li')).join(',')})`
    if (node.type === 'paragraph') return node.content?.[0]?.text ?? ''
    return node.type ?? '?'
  })
}

/** Start position of the nth top-level block, and the position after the last one. */
function blockStarts(editor: Editor): number[] {
  const starts: number[] = []
  editor.state.doc.forEach((_node, offset) => starts.push(offset))
  starts.push(editor.state.doc.content.size)
  return starts
}

/** Selects block `index` the way the drag handle does and returns what dragging it would carry. */
function pick(editor: Editor, index: number): ReturnType<NodeSelection['content']> {
  return grab(editor, index).content()
}

/** What the drag handle does on dragstart: selects the block and remembers that selection. */
function grab(editor: Editor, index: number): NodeSelection {
  const selection = NodeSelection.create(editor.state.doc, blockStarts(editor)[index])
  editor.view.dispatch(editor.state.tr.setSelection(selection))
  return selection
}

function move(editor: Editor, from: number, toBoundary: number): void {
  const dragged = grab(editor, from)
  const target = blockStarts(editor)[toBoundary]
  editor.view.dispatch(moveBlocks(editor.state, dragged.content(), target, dragged))
}

describe('moveBlocks', () => {
  it('moves a block up and down among paragraphs', () => {
    const editor = editorWith('A\n\nB\n\nC\n\nD')
    move(editor, 2, 0) // C above A
    expect(outline(editor)).toEqual(['C', 'A', 'B', 'D'])
    move(editor, 0, 4) // C to the end
    expect(outline(editor)).toEqual(['A', 'B', 'D', 'C'])
    editor.destroy()
  })

  it('leaves everything as it was when a block is dropped where it already is', () => {
    const editor = editorWith('A\n\nB\n\nC')
    move(editor, 1, 1) // B above itself
    expect(outline(editor)).toEqual(['A', 'B', 'C'])
    move(editor, 1, 2) // B below itself
    expect(outline(editor)).toEqual(['A', 'B', 'C'])
    editor.destroy()
  })

  it('moves blocks of every kind past a list without going inside it', () => {
    const editor = editorWith(
      `- one\n- two\n\n![Shot](files/a.png)\n\n\`\`\`ts\nx\n\`\`\`\n\n[Kid](./${ID}/main.md)\n\n| A |\n| --- |\n| 1 |\n\nhttps://electronjs.org`
    )
    expect(outline(editor)).toEqual([
      'ul(li,li)',
      'image',
      'codeBlock',
      'childPage',
      'table',
      'linkPreview'
    ])
    for (const [from, name] of [
      [1, 'image'],
      [2, 'codeBlock'],
      [3, 'childPage'],
      [4, 'table'],
      [5, 'linkPreview']
    ] as const) {
      move(editor, from, 0) // each one to the very top, above the list
      const now = outline(editor)
      expect(now[0]).toBe(name)
      expect(now).toContain('ul(li,li)') // the list is still a plain two-item list
      expect(now.filter((x) => x.startsWith('ul'))).toEqual(['ul(li,li)'])
    }
    editor.destroy()
  })

  it('keeps the moved block selected', () => {
    const editor = editorWith('A\n\nB\n\nC')
    move(editor, 0, 3)
    const selection = editor.state.selection
    expect(selection instanceof NodeSelection).toBe(true)
    expect((selection as NodeSelection).node.textContent).toBe('A')
    editor.destroy()
  })

  it('can be undone in one step', () => {
    const editor = editorWith('A\n\nB\n\nC')
    move(editor, 2, 0)
    expect(outline(editor)).toEqual(['C', 'A', 'B'])
    editor.commands.undo()
    expect(outline(editor)).toEqual(['A', 'B', 'C'])
    editor.destroy()
  })

  it('does not lose or duplicate content over many moves', () => {
    const editor = editorWith('A\n\nB\n\nC\n\nD\n\nE')
    for (const [from, to] of [
      [4, 0],
      [0, 3],
      [2, 5],
      [1, 0],
      [3, 2]
    ] as const)
      move(editor, from, to)
    expect([...outline(editor)].sort()).toEqual(['A', 'B', 'C', 'D', 'E'])
    editor.destroy()
  })

  it('survives a round trip to Markdown after a move', () => {
    const editor = editorWith('# Title\n\nA\n\n- x\n- y\n\nB')
    move(editor, 3, 1) // B above A
    const markdown = (
      editor.storage as unknown as { markdown: { getMarkdown: () => string } }
    ).markdown.getMarkdown()
    editor.destroy()
    expect(markdown).toBe('# Title\n\nB\n\nA\n\n- x\n- y')
  })
})

describe('isListItemSlice', () => {
  it('is true only for dragged list items', () => {
    const editor = editorWith('A\n\n- one\n- two')
    const list = editor.state.doc.child(1)
    const itemPos = blockStarts(editor)[1] + 1 // inside the list, at its first item
    const item = NodeSelection.create(editor.state.doc, itemPos).content()
    expect(list.type.name).toBe('bulletList')
    expect(isListItemSlice(item)).toBe(true)
    expect(isListItemSlice(pick(editor, 0))).toBe(false) // a paragraph
    expect(isListItemSlice(pick(editor, 1))).toBe(false) // the whole list
    editor.destroy()
  })
})
