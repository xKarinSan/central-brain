// @vitest-environment happy-dom
import { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { afterEach, describe, expect, it } from 'vitest'
import { baseExtensions } from './extensions'

let editor: Editor | null = null
afterEach(() => editor?.destroy())

const markdown = (e: Editor): string =>
  (e.storage as unknown as { markdown: { getMarkdown: () => string } }).markdown
    .getMarkdown()
    .replace(/\n$/, '')

/** An editor on some Markdown, with the caret at the end of the text `at`. */
function make(md: string, at: string): Editor {
  const e = new Editor({ extensions: baseExtensions(), content: md })
  editor = e
  let pos = 0
  e.state.doc.descendants((n, p) => {
    if (n.isText && n.text === at) pos = p + n.nodeSize - 1 // the end of the text
  })
  e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, pos)))
  return e
}

function press(e: Editor, shiftKey = false): boolean {
  const event = new KeyboardEvent('keydown', {
    key: 'Tab',
    shiftKey,
    bubbles: true,
    cancelable: true
  })
  e.view.dom.dispatchEvent(event)
  return event.defaultPrevented
}

describe('storage', () => {
  it('round-trips an indent as a div with inner Markdown', () => {
    const md = 'Parent\n\n<div data-indent>\n\nChild\n\n## Heading child\n\n</div>\n\nAfter'
    const e = new Editor({ extensions: baseExtensions(), content: md })
    editor = e
    expect(markdown(e)).toBe(md)
  })

  it('round-trips an indent in an indent, and a list or code inside one', () => {
    const md =
      'A\n\n<div data-indent>\n\nB\n\n<div data-indent>\n\nC\n\n</div>\n\n- x\n- y\n\n```js\nlet a\n```\n\n</div>'
    const e = new Editor({ extensions: baseExtensions(), content: md })
    editor = e
    expect(markdown(e)).toBe(md)
  })
})

describe('Tab', () => {
  it('puts a block under the block above it', () => {
    const e = make('One\n\nTwo', 'Two')
    expect(press(e)).toBe(true)
    expect(markdown(e)).toBe('One\n\n<div data-indent>\n\nTwo\n\n</div>')
  })

  it('works for a heading and keeps the caret in it', () => {
    const e = make('One\n\n## Two', 'Two')
    press(e)
    expect(markdown(e)).toBe('One\n\n<div data-indent>\n\n## Two\n\n</div>')
    expect(e.state.selection.$from.parent.type.name).toBe('heading')
  })

  it('joins the children of the block above, one level in and no more', () => {
    const e = make('One\n\nTwo\n\nThree', 'Two')
    press(e)
    const three = make(markdown(e), 'Three')
    press(three)
    expect(markdown(three)).toBe('One\n\n<div data-indent>\n\nTwo\n\nThree\n\n</div>')
  })

  it('goes one more level in under a child, and no further without a block above', () => {
    const e = make('One\n\n<div data-indent>\n\nTwo\n\nThree\n\n</div>', 'Three')
    press(e)
    expect(markdown(e)).toBe(
      'One\n\n<div data-indent>\n\nTwo\n\n<div data-indent>\n\nThree\n\n</div>\n\n</div>'
    )
    const first = make('One\n\n<div data-indent>\n\nTwo\n\n</div>', 'Two')
    expect(press(first)).toBe(true) // the focus stays
    expect(markdown(first)).toBe('One\n\n<div data-indent>\n\nTwo\n\n</div>')
  })

  it('does nothing to the first block of the page', () => {
    const e = make('One\n\nTwo', 'One')
    expect(press(e)).toBe(true)
    expect(markdown(e)).toBe('One\n\nTwo')
  })

  it('takes the block’s own children with it, still one level below it', () => {
    const e = make('A\n\nB\n\n<div data-indent>\n\nB1\n\n</div>', 'B')
    press(e)
    expect(markdown(e)).toBe(
      'A\n\n<div data-indent>\n\nB\n\n<div data-indent>\n\nB1\n\n</div>\n\n</div>'
    )
  })

  it('leaves lists to their own nesting', () => {
    const e = make('Before\n\n- a\n- b', 'b')
    press(e)
    expect(markdown(e)).toBe('Before\n\n- a\n  - b')
  })
})

describe('Shift+Tab', () => {
  it('moves a block back out', () => {
    const e = make('One\n\n<div data-indent>\n\nTwo\n\n</div>', 'Two')
    press(e, true)
    expect(markdown(e)).toBe('One\n\nTwo')
  })

  it('makes the blocks after it its children', () => {
    const e = make('One\n\n<div data-indent>\n\nTwo\n\nThree\n\nFour\n\n</div>', 'Two')
    press(e, true)
    expect(markdown(e)).toBe('One\n\nTwo\n\n<div data-indent>\n\nThree\n\nFour\n\n</div>')
  })

  it('keeps the blocks before it in the indent', () => {
    const e = make('One\n\n<div data-indent>\n\nTwo\n\nThree\n\n</div>', 'Three')
    press(e, true)
    expect(markdown(e)).toBe('One\n\n<div data-indent>\n\nTwo\n\n</div>\n\nThree')
  })

  it('does nothing at the top level', () => {
    const e = make('One\n\nTwo', 'Two')
    expect(press(e, true)).toBe(true)
    expect(markdown(e)).toBe('One\n\nTwo')
  })
})
