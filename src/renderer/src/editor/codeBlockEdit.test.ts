import { describe, expect, it } from 'vitest'
import {
  commentMarker,
  indent,
  lineHasContent,
  lineIndent,
  outdent,
  toggleComment
} from './codeBlockEdit'

/** Applies an edit to the text, the way the editor does. */
function run(
  text: string,
  edit: { from: number; to: number; insert: string; selFrom: number; selTo: number } | null
): { text: string; sel: [number, number] } {
  if (!edit) return { text, sel: [0, 0] }
  return {
    text: text.slice(0, edit.from) + edit.insert + text.slice(edit.to),
    sel: [edit.selFrom, edit.selTo]
  }
}

describe('indent', () => {
  it('inserts two spaces at the caret', () => {
    expect(run('ab', indent('ab', 1, 1))).toEqual({ text: 'a  b', sel: [3, 3] })
  })

  it('indents every touched line of a multi-line selection and keeps it selected', () => {
    const text = 'a\nb\nc'
    const r = run(text, indent(text, 0, 3)) // "a\nb"
    expect(r.text).toBe('  a\n  b\nc')
    expect(r.sel).toEqual([2, 7])
  })

  it('leaves blank lines alone and skips the line a selection only touches at its start', () => {
    const text = 'a\n\nb\nc'
    expect(run(text, indent(text, 0, 5)).text).toBe('  a\n\n  b\nc') // ends at the start of "c"
  })
})

describe('outdent', () => {
  it('removes up to one indent from every touched line', () => {
    const text = '    a\n b\nc'
    const r = run(text, outdent(text, 0, 9))
    expect(r.text).toBe('  a\nb\nc')
  })

  it('removes a tab', () => {
    expect(run('\ta', outdent('\ta', 1, 1)).text).toBe('a')
  })

  it('does nothing when no line is indented', () => {
    expect(outdent('a\nb', 0, 3)).toBeNull()
  })

  it('keeps the caret in place on its line', () => {
    const r = run('  ab', outdent('  ab', 3, 3))
    expect(r).toEqual({ text: 'ab', sel: [1, 1] })
  })
})

describe('toggleComment', () => {
  it('comments the lines after their indentation', () => {
    const text = 'a\n  b'
    expect(run(text, toggleComment(text, 0, text.length, '//')).text).toBe('// a\n  // b')
  })

  it('uncomments when every non-blank line is a comment', () => {
    const text = '// a\n\n  // b'
    expect(run(text, toggleComment(text, 0, text.length, '//')).text).toBe('a\n\n  b')
  })

  it('comments all of them when only some are', () => {
    const text = '// a\nb'
    expect(run(text, toggleComment(text, 0, text.length, '//')).text).toBe('// // a\n// b')
  })

  it('does nothing on blank lines only', () => {
    expect(toggleComment('\n', 0, 1, '#')).toBeNull()
  })

  it('knows the marker of common languages and none for others', () => {
    expect(commentMarker('python')).toBe('#')
    expect(commentMarker('JavaScript')).toBe('//')
    expect(commentMarker('sql')).toBe('--')
    expect(commentMarker('json')).toBeNull()
    expect(commentMarker(null)).toBeNull()
  })
})

describe('line helpers', () => {
  it('reads the indentation and content of the current line', () => {
    expect(lineIndent('a\n  b', 5)).toBe('  ')
    expect(lineHasContent('a\n  ', 4)).toBe(false)
    expect(lineHasContent('a\n  b', 5)).toBe(true)
  })
})
