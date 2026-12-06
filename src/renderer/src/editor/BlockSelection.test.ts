// @vitest-environment happy-dom
import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { baseExtensions } from './extensions'
import {
  BlockSelection,
  blocksBetween,
  getBlockSelection,
  setBlockSelection
} from './BlockSelection'

const boxes = [
  { from: 0, to: 10, top: 0, bottom: 40 },
  { from: 10, to: 20, top: 44, bottom: 84 },
  { from: 20, to: 30, top: 88, bottom: 128 }
]

describe('blocksBetween', () => {
  it('takes the run of blocks the rectangle reaches', () => {
    expect(blocksBetween(boxes, 50, 100)).toEqual({ from: 10, to: 30 })
    expect(blocksBetween(boxes, 41, 43)).toBeNull() // the gap between two blocks
    expect(blocksBetween(boxes, 30, 60)).toEqual({ from: 0, to: 20 })
  })
  it('is null when it reaches nothing', () => {
    expect(blocksBetween(boxes, 200, 300)).toBeNull()
    expect(blocksBetween([], 0, 100)).toBeNull()
  })
})

function make(markdown: string): Editor {
  return new Editor({ extensions: [...baseExtensions(), BlockSelection], content: markdown })
}
const texts = (e: Editor): string[] => {
  const out: string[] = []
  e.state.doc.forEach((n) => out.push(n.textContent))
  return out
}
const key = (editor: Editor, k: string): void => {
  editor.view.someProp('handleKeyDown', (f) =>
    f(editor.view, new KeyboardEvent('keydown', { key: k }))
  )
}

describe('block selection', () => {
  it('deletes the selected blocks with Backspace and keeps the rest', () => {
    const editor = make('one\n\ntwo\n\nthree')
    const sizes: number[] = []
    editor.state.doc.forEach((n) => sizes.push(n.nodeSize))
    setBlockSelection(editor.view, { from: sizes[0], to: sizes[0] + sizes[1] })
    expect(getBlockSelection(editor.state)).toEqual({ from: sizes[0], to: sizes[0] + sizes[1] })
    key(editor, 'Backspace')
    expect(texts(editor)).toEqual(['one', 'three'])
    expect(getBlockSelection(editor.state)).toBeNull()
    editor.destroy()
  })

  it('leaves an empty page when every block is deleted', () => {
    const editor = make('one\n\ntwo')
    setBlockSelection(editor.view, { from: 0, to: editor.state.doc.content.size })
    key(editor, 'Delete')
    expect(editor.state.doc.childCount).toBe(1)
    expect(editor.state.doc.firstChild?.textContent).toBe('')
    editor.destroy()
  })

  it('lets go on Escape, on typing and when the page changes', () => {
    const editor = make('one\n\ntwo')
    const all = { from: 0, to: editor.state.doc.content.size }
    setBlockSelection(editor.view, all)
    key(editor, 'Escape')
    expect(getBlockSelection(editor.state)).toBeNull()

    setBlockSelection(editor.view, all)
    key(editor, 'a')
    expect(getBlockSelection(editor.state)).toBeNull()
    expect(texts(editor)).toEqual(['one', 'two']) // the key was swallowed

    setBlockSelection(editor.view, all)
    editor.commands.insertContentAt(1, 'x')
    expect(getBlockSelection(editor.state)).toBeNull()
    editor.destroy()
  })
})
