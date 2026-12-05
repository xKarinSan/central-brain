import { describe, expect, it } from 'vitest'
import { buildImportTree, countScenes } from './importTree'

const f = (path: string): { path: string; json: string } => ({ path, json: '{}' })

describe('buildImportTree', () => {
  it('keeps loose files as files', () => {
    const { tree, ignored } = buildImportTree([f('a.excalidraw'), f('B.EXCALIDRAW')])
    expect(tree.files.map((x) => x.name)).toEqual(['a.excalidraw', 'B.EXCALIDRAW'])
    expect(tree.folders).toEqual([])
    expect(ignored).toBe(0)
  })

  it('nests folders as they are on disk', () => {
    const { tree } = buildImportTree([
      f('Root/a.excalidraw'),
      f('Root/sub/b.excalidraw'),
      f('Root/sub/deep/c.excalidraw'),
      f('Root/other/d.excalidraw')
    ])
    expect(tree.files).toEqual([])
    expect(tree.folders).toHaveLength(1)
    const root = tree.folders[0]
    expect(root.name).toBe('Root')
    expect(root.files.map((x) => x.name)).toEqual(['a.excalidraw'])
    expect(root.folders.map((x) => x.name)).toEqual(['sub', 'other'])
    expect(root.folders[0].folders[0]).toMatchObject({ name: 'deep' })
    expect(root.folders[0].folders[0].files.map((x) => x.name)).toEqual(['c.excalidraw'])
  })

  it('counts and leaves out other files and dot folders', () => {
    const { tree, ignored } = buildImportTree([
      f('Root/a.excalidraw'),
      f('Root/readme.md'),
      f('Root/.git/x.excalidraw'),
      f('Root/pic.png')
    ])
    expect(ignored).toBe(3)
    expect(tree.folders[0].files).toHaveLength(1)
  })

  it('accepts Windows separators', () => {
    const { tree } = buildImportTree([f('Root\\sub\\a.excalidraw')])
    expect(tree.folders[0].folders[0].files[0].name).toBe('a.excalidraw')
  })

  it('counts the scenes in a list of paths, to check the limit before reading', () => {
    expect(countScenes(['a.excalidraw', 'R/b.excalidraw', 'R/c.txt', 'R/.git/d.excalidraw'])).toBe(
      2
    )
  })
})
