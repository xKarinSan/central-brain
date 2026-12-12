// @vitest-environment happy-dom
import { Editor } from '@tiptap/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { baseExtensions } from './extensions'
import { pastedClipId, pasteClip } from './PasteClip'

const clip = {
  id: 'abc-123',
  title: 'T',
  sourceUrl: 'https://a.test/',
  capturedAt: '',
  markdown:
    'Source: [T](https://a.test/)\n\n## Head\n\n![cat](files/x.png)\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\nhttps://youtu.be/dQw4w9WgXcQ'
}

function data(html: string, text: string): DataTransfer {
  return { getData: (type: string) => (type === 'text/html' ? html : text) } as DataTransfer
}

let editor: Editor
beforeEach(() => {
  editor = new Editor({ extensions: baseExtensions(), content: '<p>start</p>' })
})
afterEach(() => {
  editor.destroy()
  delete (window as unknown as { api?: unknown }).api
})

function setApi(api: unknown): void {
  ;(window as unknown as { api: unknown }).api = api
}

describe('pastedClipId', () => {
  it('reads the marker from the clipboard HTML', () => {
    expect(pastedClipId('<meta><div data-cb-clip="abc-123"><p>x</p></div>', 'x', null)).toBe(
      'abc-123'
    )
  })

  it('recognises the last copied clip by its text when the marker is gone', () => {
    const last = { id: 'abc-123', markdown: ' hello ' }
    expect(pastedClipId('<p>hello</p>', 'hello', last)).toBe('abc-123')
    expect(pastedClipId('<p>other</p>', 'other', last)).toBeNull()
    expect(pastedClipId('', '', last)).toBeNull()
  })

  it('is null for an ordinary paste', () => {
    expect(pastedClipId('<p>x</p>', 'x', null)).toBeNull()
  })
})

describe('pasteClip', () => {
  it('lets an ordinary paste through', () => {
    expect(pasteClip(editor, 'n1', data('<p>x</p>', 'x'))).toBe(false)
  })

  it('does nothing in a read-only editor', () => {
    editor.setEditable(false)
    expect(pasteClip(editor, 'n1', data('<div data-cb-clip="abc-123"></div>', 'x'))).toBe(false)
  })

  it('inserts the clip as blocks: heading, image, table and video', async () => {
    const pasteInto = vi.fn().mockResolvedValue(clip.markdown)
    setApi({ clip: { read: async () => clip, pasteInto } })
    expect(pasteClip(editor, 'n1', data('<div data-cb-clip="abc-123"></div>', 'x'))).toBe(true)
    await vi.waitFor(() => expect(pasteInto).toHaveBeenCalledWith('n1'))
    await vi.waitFor(() => {
      const types = JSON.stringify(editor.getJSON())
      expect(types).toContain('"type":"heading"')
      expect(types).toContain('"type":"image"')
      expect(types).toContain('"type":"table"')
      expect(types).toContain('"type":"video"')
    })
  })

  it('inserts the pasted text when the clip has been replaced', async () => {
    setApi({ clip: { read: async () => ({ ...clip, id: 'newer' }), pasteInto: vi.fn() } })
    expect(
      pasteClip(editor, 'n1', data('<div data-cb-clip="abc-123"></div>', 'fallback text'))
    ).toBe(true)
    await vi.waitFor(() => expect(editor.getText()).toContain('fallback text'))
  })
})
