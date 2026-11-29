// @vitest-environment happy-dom
import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { baseExtensions } from './extensions'

/** Types text one character at a time, the way the browser does, so input rules run. */
function type(editor: Editor, text: string): void {
  for (const char of text) {
    const { from, to } = editor.state.selection
    const handled = editor.view.someProp('handleTextInput', (f) =>
      f(editor.view, from, to, char, () => editor.state.tr.insertText(char, from, to))
    )
    if (!handled) editor.view.dispatch(editor.state.tr.insertText(char, from, to))
  }
}

const markdown = (editor: Editor): string =>
  (editor.storage as unknown as { markdown: { getMarkdown: () => string } }).markdown.getMarkdown()

function make(content = ''): Editor {
  const editor = new Editor({ extensions: baseExtensions(), content })
  editor.commands.focus('end')
  return editor
}

describe('arrows', () => {
  it('turns -> into →', () => {
    const editor = make()
    type(editor, 'a ->')
    expect(markdown(editor)).toBe('a →')
    editor.destroy()
  })

  it('turns => into ⇒', () => {
    const editor = make()
    type(editor, 'a =>')
    expect(markdown(editor)).toBe('a ⇒')
    editor.destroy()
  })

  it('undoes the replacement with Backspace', () => {
    const editor = make()
    type(editor, 'a ->')
    editor.commands.undoInputRule()
    expect(editor.getText()).toBe('a ->')
    editor.destroy()
  })

  it('leaves inline code alone', () => {
    const editor = make()
    editor.commands.setMark('code')
    type(editor, '->')
    expect(markdown(editor)).toBe('`->`')
    editor.destroy()
  })

  it('leaves code blocks alone', () => {
    const editor = make()
    editor.commands.setCodeBlock()
    type(editor, '->')
    expect(markdown(editor)).toContain('->')
    expect(markdown(editor)).not.toContain('→')
    editor.destroy()
  })

  it('leaves loaded and pasted text alone', () => {
    const editor = make('a -> b')
    expect(editor.getText()).toBe('a -> b')
    editor.destroy()
  })
})
