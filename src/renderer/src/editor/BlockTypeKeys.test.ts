// @vitest-environment happy-dom
import { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { afterEach, describe, expect, it } from 'vitest'
import { BLOCK_TYPE_KEYS } from './BlockTypeKeys'
import { CodeBlock } from './CodeBlock'
import { baseExtensions } from './extensions'

let editor: Editor | null = null
afterEach(() => editor?.destroy())

function make(md: string, at: string): Editor {
  const e = new Editor({ extensions: baseExtensions({ codeBlock: CodeBlock }), content: md })
  editor = e
  let pos = 0
  e.state.doc.descendants((n, p) => {
    if (n.isText && n.text === at) pos = p + 1
  })
  e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, pos)))
  return e
}

/** Presses Ctrl+Shift+<digit>, the way a browser reports it. */
function press(e: Editor, digit: string): void {
  e.view.dom.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: ')!@#$%^&*('[Number(digit)],
      code: `Digit${digit}`,
      keyCode: 48 + Number(digit),
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true
    })
  )
}

const markdown = (e: Editor): string =>
  (e.storage as unknown as { markdown: { getMarkdown: () => string } }).markdown
    .getMarkdown()
    .replace(/\n$/, '')

describe('turn into keys', () => {
  it('has the Notion keys', () => {
    expect(Object.keys(BLOCK_TYPE_KEYS)).toHaveLength(9)
  })

  it.each([
    ['1', '# Hello'],
    ['2', '## Hello'],
    ['3', '### Hello'],
    ['5', '- Hello'],
    ['6', '1. Hello'],
    ['8', '```\nHello\n```'],
    ['9', '> Hello']
  ])('Ctrl+Shift+%s turns a paragraph into %j', (digit, expected) => {
    const e = make('Hello', 'Hello')
    press(e, digit)
    expect(markdown(e)).toBe(expected)
  })

  it('Ctrl+Shift+7 makes a toggle', () => {
    const e = make('Hello', 'Hello')
    press(e, '7')
    expect(markdown(e)).toContain('<details><summary>Hello</summary>')
  })

  it('Ctrl+Shift+0 turns a heading, a list item and a code block back into text', () => {
    for (const md of ['## Hello', '- Hello', '```\nHello\n```']) {
      const e = make(md, 'Hello')
      press(e, '0')
      expect(markdown(e)).toBe('Hello')
      e.destroy()
    }
  })

  it('works on the block the cursor is in, not the others', () => {
    const e = make('One\n\nTwo', 'Two')
    press(e, '1')
    expect(markdown(e)).toBe('One\n\n# Two')
  })
})
