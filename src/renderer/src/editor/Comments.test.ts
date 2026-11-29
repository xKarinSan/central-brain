// @vitest-environment happy-dom
import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import {
  addCommentRange,
  Comments,
  getCommentRanges,
  removeCommentRange,
  renameCommentRange,
  setActiveComment,
  setCommentRanges
} from './Comments'
import { baseExtensions } from './extensions'

// "Hello brave new world": the text starts at position 1, so "brave" is 7 to 12.
function make(): Editor {
  const editor = new Editor({
    extensions: [...baseExtensions(), Comments],
    content: 'Hello brave new world'
  })
  setCommentRanges(editor, [{ id: 'a', from: 7, to: 12 }])
  return editor
}

const slice = (editor: Editor, id: string): string => {
  const r = getCommentRanges(editor).find((x) => x.id === id)
  return r ? editor.state.doc.textBetween(r.from, r.to) : ''
}

describe('Comments plugin', () => {
  it('keeps the range on its text when text is typed before it', () => {
    const editor = make()
    editor.commands.insertContentAt(1, 'Oh, ')
    expect(slice(editor, 'a')).toBe('brave')
    editor.destroy()
  })

  it('does not take in text typed at either end of it', () => {
    const editor = make()
    editor.commands.insertContentAt(12, 'XX')
    editor.commands.insertContentAt(7, 'YY')
    expect(slice(editor, 'a')).toBe('brave')
    editor.destroy()
  })

  it('grows when text is typed inside it', () => {
    const editor = make()
    editor.commands.insertContentAt(9, '--')
    expect(slice(editor, 'a')).toBe('br--ave')
    editor.destroy()
  })

  it('loses the range when its text is deleted', () => {
    const editor = make()
    editor.commands.deleteRange({ from: 7, to: 12 })
    expect(getCommentRanges(editor)).toEqual([])
    editor.destroy()
  })

  it('adds, renames and removes ranges, and marks one active', () => {
    const editor = make()
    addCommentRange(editor, { id: 'draft', from: 1, to: 6 })
    expect(getCommentRanges(editor).map((r) => r.id)).toEqual(['a', 'draft'])
    renameCommentRange(editor, 'draft', 'b')
    expect(slice(editor, 'b')).toBe('Hello')
    setActiveComment(editor, 'b')
    expect(editor.view.dom.querySelector('.cb-comment--active')?.textContent).toBe('Hello')
    removeCommentRange(editor, 'a')
    expect(getCommentRanges(editor).map((r) => r.id)).toEqual(['b'])
    editor.destroy()
  })

  it('draws a highlight for each range without changing the Markdown', () => {
    const editor = make()
    expect(editor.view.dom.querySelector('.cb-comment')?.textContent).toBe('brave')
    const markdown = (
      editor.storage as unknown as { markdown: { getMarkdown: () => string } }
    ).markdown.getMarkdown()
    expect(markdown).toBe('Hello brave new world')
    editor.destroy()
  })

  it('does not put comment changes on the undo stack', () => {
    const editor = make()
    editor.commands.insertContentAt(1, 'X')
    addCommentRange(editor, { id: 'b', from: 1, to: 3 })
    editor.commands.undo()
    expect(editor.getText()).toBe('Hello brave new world')
    editor.destroy()
  })
})
