import { describe, expect, it } from 'vitest'
import { prepareMarkdownExport, safeFileName } from './exportMarkdown'

const A = '0b2f3c1e-9a4d-4c6e-8f10-2d5b7a9c1e34'
const B = '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f'
const C = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
const link = (id: string, title: string): string => `[${title}](./${id}/main.md)`

const opts = (
  children: Record<string, string> = {},
  assetsFolder = 'Architecture.assets',
  title = 'Architecture'
): Parameters<typeof prepareMarkdownExport>[1] => ({
  title,
  assetsFolder,
  childTitle: (id) => children[id]
})

describe('prepareMarkdownExport', () => {
  it('adds the title as a heading and ends with one newline', () => {
    expect(prepareMarkdownExport('Hello.\n\n\n', opts()).markdown).toBe(
      '# Architecture\n\nHello.\n'
    )
  })

  it('exports an empty note as just the heading', () => {
    expect(prepareMarkdownExport('', opts()).markdown).toBe('# Architecture\n')
    expect(prepareMarkdownExport('\n\n', opts({}, 'x', '   ')).markdown).toBe('# Untitled\n')
  })

  it('rewrites image paths to the assets folder, URL-encoded, and lists them once', () => {
    const body =
      'Intro.\n\n![Shot](files/aaa.png)\n\n![](files/bbb.webp)\n\n![Again](files/aaa.png)'
    const out = prepareMarkdownExport(body, opts({}, 'My Notes.assets'))
    expect(out.markdown).toContain('![Shot](My%20Notes.assets/aaa.png)')
    expect(out.markdown).toContain('![](My%20Notes.assets/bbb.webp)')
    expect(out.markdown).toContain('![Again](My%20Notes.assets/aaa.png)')
    expect(out.markdown).not.toContain('(files/')
    expect(out.images.sort()).toEqual(['aaa.png', 'bbb.webp'])
  })

  it('leaves ordinary images and links alone', () => {
    const body =
      '![remote](https://a.com/x.png)\n\n![local](other/x.png)\n\n[docs](files/readme.md)'
    const out = prepareMarkdownExport(body, opts())
    expect(out.markdown).toContain('![remote](https://a.com/x.png)')
    expect(out.markdown).toContain('![local](other/x.png)')
    expect(out.markdown).toContain('[docs](files/readme.md)')
    expect(out.images).toEqual([])
  })

  it('turns neighbouring child page rows into one tight list of titles', () => {
    const body = `Sub-pages\n\n${link(A, 'Data model')}\n\n${link(B, 'IPC contracts')}\n\nAfter.`
    const out = prepareMarkdownExport(body, opts({ [A]: 'Data model', [B]: 'IPC contracts' }))
    expect(out.markdown).toBe(
      '# Architecture\n\nSub-pages\n\n- Data model\n- IPC contracts\n\nAfter.\n'
    )
  })

  it('uses the live title, not the one written in the link', () => {
    const out = prepareMarkdownExport(link(A, 'Old name'), opts({ [A]: 'New name' }))
    expect(out.markdown).toBe('# Architecture\n\n- New name\n')
  })

  it('drops trashed or unknown children and the blank line around them', () => {
    const body = `Before.\n\n${link(A, 'Kept')}\n\n${link(B, 'Gone')}\n\n${link(C, 'Unknown')}\n\nAfter.`
    const out = prepareMarkdownExport(body, opts({ [A]: 'Kept' }))
    expect(out.markdown).toBe('# Architecture\n\nBefore.\n\n- Kept\n\nAfter.\n')
  })

  it('escapes characters that would change the meaning of a title', () => {
    const out = prepareMarkdownExport(link(A, 'x'), opts({ [A]: 'A *star* [x] <b> _u_' }))
    expect(out.markdown).toContain('- A \\*star\\* \\[x\\] \\<b\\> \\_u\\_')
    // brackets in the note title are escaped in the heading too
    expect(prepareMarkdownExport('x', opts({}, 'a', 'Plan [v2]')).markdown).toBe(
      '# Plan \\[v2\\]\n\nx\n'
    )
  })

  it('leaves code fences untouched, including image and child link look-alikes', () => {
    const body = [
      '```md',
      '![x](files/aaa.png)',
      link(A, 'Kid'),
      '```',
      '',
      '![y](files/bbb.png)'
    ].join('\n')
    const out = prepareMarkdownExport(body, opts({ [A]: 'Kid' }))
    expect(out.markdown).toContain('```md\n![x](files/aaa.png)\n' + link(A, 'Kid') + '\n```')
    expect(out.markdown).toContain('![y](Architecture.assets/bbb.png)')
    expect(out.images).toEqual(['bbb.png'])
  })

  it('keeps tables, marks, bare urls and html as they are', () => {
    const body =
      '| A | B |\n| --- | --- |\n| <u>x</u> | **y** |\n\nhttps://electronjs.org\n\n<mark>hi</mark>'
    expect(prepareMarkdownExport(body, opts()).markdown).toBe(`# Architecture\n\n${body}\n`)
  })

  it('handles Windows line endings in child rows', () => {
    const out = prepareMarkdownExport(`A\r\n\r\n${link(A, 'Kid')}\r\n`, opts({ [A]: 'Kid' }))
    expect(out.markdown).toContain('- Kid')
  })
})

describe('prepareMarkdownExport: diagrams', () => {
  const D = 'c3e1b5f4-7d9a-4e3c-9f40-2d8bab6c3001'
  const line = `[Flow](diagram:${D})`
  const withDiagram = (
    info: { title: string; hasImage: boolean } | undefined
  ): ReturnType<typeof opts> => ({
    ...opts(),
    diagram: () => info
  })

  it('writes a diagram with a picture as an image in the assets folder', () => {
    const out = prepareMarkdownExport(line, withDiagram({ title: 'Flow', hasImage: true }))
    expect(out.markdown).toBe(`# Architecture\n\n![Flow](Architecture.assets/diagram-${D}.svg)\n`)
    expect(out.diagrams).toEqual([D])
  })

  it('names a diagram that has no picture, and one that is gone, without throwing', () => {
    expect(
      prepareMarkdownExport(line, withDiagram({ title: 'Flow', hasImage: false })).markdown
    ).toContain('_Diagram: Flow_')
    const gone = prepareMarkdownExport(line, withDiagram(undefined))
    expect(gone.markdown).toContain('_Diagram not available_')
    expect(gone.diagrams).toEqual([])
    expect(prepareMarkdownExport(line, opts()).markdown).toContain('_Diagram not available_')
  })

  it('leaves a diagram link inside a code fence as it is', () => {
    const body = '```\n' + line + '\n```'
    expect(prepareMarkdownExport(body, withDiagram(undefined)).markdown).toContain(line)
  })
})

describe('safeFileName', () => {
  it('removes characters that are not allowed in file names', () => {
    expect(safeFileName('Plan: v2 / "final"?')).toBe('Plan v2 final')
    expect(safeFileName('a<b>c|d*e\\f')).toBe('abcdef')
  })

  it('trims, collapses spaces and drops trailing dots', () => {
    expect(safeFileName('  My   note...  ')).toBe('My note')
  })

  it('falls back for empty, dot-only and reserved names', () => {
    for (const name of ['', '   ', '...', '???', 'CON', 'nul', 'COM1'])
      expect(safeFileName(name)).toBe('Untitled')
    expect(safeFileName('', 'Page')).toBe('Page')
  })

  it('keeps ordinary and non-latin titles and limits the length', () => {
    expect(safeFileName('Café 計画')).toBe('Café 計画')
    expect(safeFileName('x'.repeat(300)).length).toBe(120)
    expect(safeFileName('CONSOLE')).toBe('CONSOLE')
  })
})
