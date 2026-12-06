// @vitest-environment happy-dom
import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { baseExtensions } from './extensions'
import { pasteUrlAsCard } from './PasteLinkCard'

function make(content: string): Editor {
  const editor = new Editor({ extensions: baseExtensions(), content })
  editor.commands.focus('end')
  return editor
}

const types = (editor: Editor): string[] => editor.getJSON().content?.map((n) => n.type ?? '') ?? []

describe('pasteUrlAsCard', () => {
  it('replaces an empty paragraph with a card', () => {
    const editor = make('')
    expect(pasteUrlAsCard(editor, ' https://example.com/a ')).toBe(true)
    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: 'linkPreview',
      attrs: { url: 'https://example.com/a' }
    })
    editor.destroy()
  })

  it('makes a video block of a YouTube address', () => {
    const editor = make('')
    expect(pasteUrlAsCard(editor, 'https://youtu.be/dQw4w9WgXcQ?t=5')).toBe(true)
    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: 'video',
      attrs: { url: 'https://youtu.be/dQw4w9WgXcQ?t=5' }
    })
    editor.destroy()
  })

  it('leaves a paragraph that already has text', () => {
    const editor = make('hello')
    expect(pasteUrlAsCard(editor, 'https://example.com')).toBe(false)
    expect(types(editor)).toEqual(['paragraph'])
    editor.destroy()
  })

  it('ignores text that is not a single web address', () => {
    const editor = make('')
    expect(pasteUrlAsCard(editor, 'see https://example.com')).toBe(false)
    expect(pasteUrlAsCard(editor, 'mailto:a@b.co')).toBe(false)
    expect(types(editor)).toEqual(['paragraph'])
    editor.destroy()
  })

  it('does not replace an empty list item', () => {
    const editor = make('')
    editor.commands.toggleBulletList()
    expect(pasteUrlAsCard(editor, 'https://example.com')).toBe(false)
    editor.destroy()
  })

  it('does not replace selected text', () => {
    const editor = make('hello')
    editor.commands.selectAll()
    expect(pasteUrlAsCard(editor, 'https://example.com')).toBe(false)
    editor.destroy()
  })
})
