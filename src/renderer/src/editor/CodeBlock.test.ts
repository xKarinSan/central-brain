// @vitest-environment happy-dom
import { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { afterEach, describe, expect, it } from 'vitest'
import { CodeBlock } from './CodeBlock'
import { baseExtensions } from './extensions'

let editor: Editor | null = null
afterEach(() => editor?.destroy())

/** An editor holding one code block, with the caret (or selection) at offsets in the code. */
function make(code: string, language: string | null, from: number, to = from): Editor {
  editor = new Editor({
    extensions: baseExtensions({ codeBlock: CodeBlock }),
    content: {
      type: 'doc',
      content: [
        {
          type: 'codeBlock',
          attrs: { language },
          content: code ? [{ type: 'text', text: code }] : []
        }
      ]
    }
  })
  const start = 1
  editor.view.dispatch(
    editor.state.tr.setSelection(TextSelection.create(editor.state.doc, start + from, start + to))
  )
  return editor
}

function press(e: Editor, key: string, mods: Partial<KeyboardEventInit> = {}): void {
  e.view.dom.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mods })
  )
}

const code = (e: Editor): string => e.state.doc.firstChild!.textContent
const sel = (e: Editor): [number, number] => [e.state.selection.from - 1, e.state.selection.to - 1]

describe('code block keys', () => {
  it('Tab indents all selected lines; Shift+Tab takes it back', () => {
    const e = make('a\nb', null, 0, 3)
    press(e, 'Tab')
    expect(code(e)).toBe('  a\n  b')
    press(e, 'Tab', { shiftKey: true })
    expect(code(e)).toBe('a\nb')
  })

  it('Tab at a caret inserts two spaces', () => {
    const e = make('ab', null, 1)
    press(e, 'Tab')
    expect(code(e)).toBe('a  b')
    expect(sel(e)).toEqual([3, 3])
  })

  it('Enter keeps the indentation of the line', () => {
    const e = make('  foo', null, 5)
    press(e, 'Enter')
    expect(code(e)).toBe('  foo\n  ')
  })

  it('Enter on an unindented line is a plain new line', () => {
    const e = make('foo', null, 3)
    press(e, 'Enter')
    expect(code(e)).toBe('foo\n')
  })

  it('Ctrl+A selects the code first, then leaves the second press to the page', () => {
    const e = make('abc\ndef', null, 2)
    press(e, 'a', { ctrlKey: true })
    expect(sel(e)).toEqual([0, 7])
  })

  it('Ctrl+/ comments and uncomments with the language marker', () => {
    const e = make('a\nb', 'python', 0, 3)
    press(e, '/', { ctrlKey: true })
    expect(code(e)).toBe('# a\n# b')
    press(e, '/', { ctrlKey: true })
    expect(code(e)).toBe('a\nb')
  })

  it('Ctrl+/ does nothing for a language without line comments', () => {
    const e = make('{}', 'json', 0)
    press(e, '/', { ctrlKey: true })
    expect(code(e)).toBe('{}')
  })

  it('Ctrl+D duplicates the block', () => {
    const e = make('x', null, 0)
    press(e, 'd', { ctrlKey: true })
    expect(e.state.doc.child(0).type.name).toBe('codeBlock')
    expect(e.state.doc.child(1).textContent).toBe('x')
  })
})

describe('code block markdown', () => {
  it('still serializes as a fence', () => {
    const e = make('a\n  b', 'python', 0)
    const md = (
      e.storage as unknown as { markdown: { getMarkdown: () => string } }
    ).markdown.getMarkdown()
    expect(md).toBe('```python\na\n  b\n```')
  })
})

describe('Tab outside a code block', () => {
  function tab(
    content: string,
    textOfItem: string,
    shiftKey = false
  ): { e: Editor; prevented: boolean } {
    const e = new Editor({ extensions: baseExtensions(), content })
    editor = e
    let pos = 0
    e.state.doc.descendants((n, p) => {
      if (n.isText && n.text === textOfItem) pos = p + 1
    })
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, pos)))
    const event = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey,
      bubbles: true,
      cancelable: true
    })
    e.view.dom.dispatchEvent(event)
    return { e, prevented: event.defaultPrevented }
  }

  it('nests a later list item under the one above', () => {
    const { e, prevented } = tab('- a\n- b', 'b')
    expect(prevented).toBe(true)
    expect(e.getHTML()).toContain('<li><p>a</p><ul')
  })

  it('does not let the focus leave when the first item cannot nest', () => {
    const { e, prevented } = tab('- a\n- b', 'a')
    expect(prevented).toBe(true)
    expect(e.getHTML()).not.toContain('<ul class="tight" data-tight="true"><li><p>a</p><ul')
  })

  it('does not let the focus leave from a paragraph either, for Tab and Shift+Tab', () => {
    expect(tab('hello', 'hello').prevented).toBe(true)
    expect(tab('hello', 'hello', true).prevented).toBe(true)
  })
})

describe('Tab and the scroll position', () => {
  it('puts the scroll position back when the page jumps during the change', async () => {
    const scroller = document.createElement('div')
    document.body.appendChild(scroller)
    const e = new Editor({
      element: scroller,
      extensions: baseExtensions(),
      content: '- a\n- b'
    })
    editor = e
    let pos = 0
    e.state.doc.descendants((n, p) => {
      if (n.isText && n.text === 'b') pos = p + 1
    })
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, pos)))
    scroller.scrollTop = 120
    e.view.dom.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    )
    scroller.scrollTop = 0 // what the browser did
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(scroller.scrollTop).toBe(120)
    scroller.remove()
  })
})
