// @vitest-environment happy-dom
import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { baseExtensions } from './extensions'
import { captureAnchor, indexText, locateAnchor, MAX_QUOTE } from './commentAnchors'

function load(md: string): Editor {
  return new Editor({ extensions: baseExtensions(), content: md })
}

/** The text a pair of positions covers. */
const textOf = (editor: Editor, range: { from: number; to: number } | null): string | null =>
  range ? editor.state.doc.textBetween(range.from, range.to, '\n', '\n') : null

describe('indexText', () => {
  it('puts a line break between blocks and none before the first', () => {
    const editor = load('One\n\nTwo\n\n- Three')
    expect(indexText(editor.state.doc).text).toBe('One\nTwo\nThree')
    editor.destroy()
  })

  it('counts a hard break as a line break', () => {
    const editor = new Editor({
      extensions: baseExtensions(),
      content: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'a' },
              { type: 'hardBreak' },
              { type: 'text', text: 'b' }
            ]
          }
        ]
      }
    })
    expect(indexText(editor.state.doc).text).toBe('a\nb')
    editor.destroy()
  })
})

describe('captureAnchor and locateAnchor', () => {
  it('finds again the text that was captured', () => {
    const editor = load('The quick brown fox jumps.')
    const doc = editor.state.doc
    const from = 1 + 'The '.length
    const anchor = captureAnchor(doc, from, from + 'quick brown'.length)
    expect(anchor).toEqual({ quote: 'quick brown', prefix: 'The ', suffix: ' fox jumps.' })
    expect(textOf(editor, locateAnchor(doc, anchor!))).toBe('quick brown')
    editor.destroy()
  })

  it('keeps only about thirty characters of context', () => {
    const editor = load(`${'a'.repeat(50)} target ${'b'.repeat(50)}`)
    const from = 1 + 51
    const anchor = captureAnchor(editor.state.doc, from, from + 6)!
    expect(anchor.quote).toBe('target')
    expect(anchor.prefix).toBe(`${'a'.repeat(29)} `)
    expect(anchor.suffix).toBe(` ${'b'.repeat(29)}`)
    editor.destroy()
  })

  it('works across blocks and marks', () => {
    const editor = load('First **bold** line\n\nSecond line')
    const doc = editor.state.doc
    const anchor = captureAnchor(doc, 7, doc.content.size - 1)!
    expect(anchor.quote).toBe('bold line\nSecond line')
    const range = locateAnchor(doc, anchor)
    expect(textOf(editor, range)).toBe('bold line\nSecond line')
    editor.destroy()
  })

  it('picks the repeat whose surroundings match', () => {
    const editor = load('red apple, green apple, blue apple')
    const doc = editor.state.doc
    const second = captureAnchor(
      doc,
      1 + 'red apple, green '.length,
      1 + 'red apple, green apple'.length
    )!
    expect(second.quote).toBe('apple')
    const range = locateAnchor(doc, second)!
    expect(range.from).toBe(1 + 'red apple, green '.length)
    editor.destroy()
  })

  it('still finds the text after other text is added or removed around it', () => {
    const before = load('Intro.\n\nThe important part.\n\nOutro.')
    const doc = before.state.doc
    // Each paragraph takes two positions more than its text, so the second one's text starts here.
    const from = 'Intro.'.length + 2 + 1 + 'The '.length
    const anchor = captureAnchor(doc, from, from + 'important'.length)!
    before.destroy()

    const after = load('A new first paragraph.\n\nIntro.\n\nThe important part, edited.')
    expect(textOf(after, locateAnchor(after.state.doc, anchor))).toBe('important')
    after.destroy()
  })

  it('returns null when the text is gone', () => {
    const editor = load('Something else entirely.')
    const anchor = { quote: 'important', prefix: 'The ', suffix: ' part' }
    expect(locateAnchor(editor.state.doc, anchor)).toBeNull()
    editor.destroy()
  })

  it('refuses nothing, only spaces, and too much text', () => {
    const spaces = new Editor({
      extensions: baseExtensions(),
      content: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: '  ' }] }]
      }
    })
    expect(captureAnchor(spaces.state.doc, 1, 3)).toBeNull() // only spaces
    expect(captureAnchor(spaces.state.doc, 2, 2)).toBeNull() // nothing selected
    spaces.destroy()

    const long = load('x'.repeat(MAX_QUOTE + 1))
    expect(captureAnchor(long.state.doc, 1, long.state.doc.content.size - 1)).toBeNull()
    long.destroy()
  })
})
