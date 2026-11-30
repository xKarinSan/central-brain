import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { serializeDiagramMeta, type DiagramMeta } from './diagramMeta'
import { parseNote, serializeNote } from './frontmatter'
import { VaultService } from './VaultService'

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cb-vault-'))
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

async function note(
  path: string[],
  title: string,
  extra: { deleted?: boolean; at?: string } = {}
): Promise<void> {
  const dir = join(root, 'notes', ...path)
  await mkdir(dir, { recursive: true })
  await writeFile(
    join(dir, 'main.md'),
    serializeNote(
      {
        title,
        deleted: !!extra.deleted,
        deletedAt: extra.at,
        lastUpdatedAt: '2026-11-28T02:08:00+08:00'
      },
      'body\n'
    )
  )
}

async function diagram(id: string, meta: Partial<DiagramMeta> | string | null): Promise<void> {
  const dir = join(root, 'diagrams', id)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'main.excalidraw'), '{}')
  if (meta === null) return
  const text =
    typeof meta === 'string'
      ? meta
      : serializeDiagramMeta({
          name: id,
          isDeleted: false,
          lastModified: '2026-11-28T02:08:00+08:00',
          deletedDate: null,
          ...meta
        })
  await writeFile(join(dir, 'metadata.json'), text)
}

describe('frontmatter', () => {
  it('round-trips awkward titles and keeps the body', () => {
    const meta = { title: 'Re: "Plan" #1', deleted: true, deletedAt: '2026-11-28T02:08:00+08:00' }
    const parsed = parseNote(serializeNote(meta, '# Hi\n---\ntext'))
    expect(parsed.meta).toEqual(meta)
    expect(parsed.body).toBe('# Hi\n---\ntext')
  })

  it('returns defaults when there is no frontmatter', () => {
    expect(parseNote('just text')).toEqual({
      meta: { title: '', deleted: false },
      body: 'just text'
    })
  })
})

describe('VaultService', () => {
  it('scans nested notes and parents, skipping the files folder', async () => {
    await note(['a1'], 'Home')
    await note(['a1', 'c3'], 'Projects')
    await mkdir(join(root, 'notes', 'a1', 'files'), { recursive: true })
    await writeFile(join(root, 'notes', 'a1', 'files', 'x.png'), 'png')
    const v = new VaultService(root)
    await v.init()
    const idx = v.getIndex()
    expect(Object.keys(idx).sort()).toEqual(['a1', 'c3'])
    expect(idx.c3).toMatchObject({ type: 'note', title: 'Projects', parent: 'a1', deleted: false })
    expect(v.notePath('c3')).toBe(join(root, 'notes', 'a1', 'c3', 'main.md'))
  })

  it('rebuilds the same tree after index.json is deleted', async () => {
    await note(['a1'], 'Home')
    await note(['a1', 'c3'], 'Projects')
    const first = new VaultService(root)
    await first.init()
    const before = first.getTree()
    await rm(join(root, '.central-brain', 'index.json'))
    const second = new VaultService(root)
    await second.init()
    expect(second.getTree()).toEqual(before)
    expect(
      JSON.parse(await readFile(join(root, '.central-brain', 'index.json'), 'utf8'))
    ).toHaveProperty('c3')
  })

  it('recovers from a corrupt index', async () => {
    await note(['a1'], 'Home')
    await mkdir(join(root, '.central-brain'), { recursive: true })
    await writeFile(join(root, '.central-brain', 'index.json'), '{not json')
    const v = new VaultService(root)
    await v.init()
    expect(v.getIndex().a1.title).toBe('Home')
  })

  it('reads diagram name and deleted state from metadata.json', async () => {
    await diagram('d1', { name: 'Flow', isDeleted: false })
    await diagram('d2', { name: 'Old', isDeleted: true, deletedDate: '2026-11-01T00:00:00Z' })
    const v = new VaultService(root)
    await v.init()
    expect(v.getTree().diagrams).toMatchObject([{ id: 'd1', title: 'Flow' }])
    expect(v.getIndex().d2).toMatchObject({ deleted: true, deletedAt: '2026-11-01T00:00:00Z' })
    expect(v.getTree().archivedCount).toBe(1)
    expect(v.diagramPath('d1')).toBe(join(root, 'diagrams', 'd1', 'main.excalidraw'))
  })

  it('keeps diagram names and deleted state when index.json is deleted', async () => {
    await diagram('d1', { name: 'Old', isDeleted: true, deletedDate: '2026-11-01T00:00:00Z' })
    await new VaultService(root).init()
    await rm(join(root, '.central-brain', 'index.json'))
    const v = new VaultService(root)
    await v.init()
    expect(v.getIndex().d1).toMatchObject({ title: 'Old', deleted: true })
  })

  it('falls back to the id when metadata.json is missing or invalid, and skips folders without a scene', async () => {
    await diagram('d1', null)
    await diagram('d2', 'not json')
    await mkdir(join(root, 'diagrams', 'empty'), { recursive: true })
    const v = new VaultService(root)
    await v.init()
    const diagramIds = Object.entries(v.getIndex())
      .filter(([, item]) => item.type === 'diagram')
      .map(([id]) => id)
    expect(diagramIds.sort()).toEqual(['d1', 'd2'])
    expect(v.getIndex().d1).toMatchObject({ title: 'd1', deleted: false })
    expect(v.getIndex().d2).toMatchObject({ title: 'd2', deleted: false })
  })

  it('hides deleted notes from the tree and counts only archive roots', async () => {
    const t = '2026-11-28T02:08:00+08:00'
    await note(['p'], 'Parent', { deleted: true, at: t })
    await note(['p', 'c1'], 'Cascaded', { deleted: true, at: t })
    await note(['p', 'c2'], 'Earlier', { deleted: true, at: '2026-11-20T00:00:00+08:00' })
    await note(['live'], 'Live')
    const v = new VaultService(root)
    await v.init()
    expect(v.getTree().notes.map((n) => n.title)).toEqual(['Live'])
    expect(v.getTree().archivedCount).toBe(2) // Parent + Earlier; Cascaded is covered by Parent
  })

  it('leaves no temp files behind after writes', async () => {
    await note(['a1'], 'Home')
    await new VaultService(root).init()
    expect(await readdir(join(root, '.central-brain'))).toEqual(['index.json'])
  })

  it('reports unusable folders', async () => {
    expect(await VaultService.isUsable(join(root, 'missing'))).toBe(false)
    expect(await VaultService.isUsable(root)).toBe(true)
  })

  describe('createItem', () => {
    it('names three notes in a row untitled, untitled (1), untitled (2)', async () => {
      const v = new VaultService(root)
      await v.init()
      const ids = [
        await v.createItem('note'),
        await v.createItem('note'),
        await v.createItem('note')
      ]
      expect(ids.map((id) => v.getIndex()[id].title)).toEqual([
        'untitled',
        'untitled (1)',
        'untitled (2)'
      ])
    })

    it('gives concurrent creates distinct names', async () => {
      const v = new VaultService(root)
      await v.init()
      const ids = await Promise.all([
        v.createItem('note'),
        v.createItem('note'),
        v.createItem('note')
      ])
      const titles = ids.map((id) => v.getIndex()[id].title)
      expect(new Set(titles).size).toBe(3)
    })

    it('writes a note with frontmatter and persists it across a rebuild', async () => {
      const v = new VaultService(root)
      await v.init()
      const id = await v.createItem('note')
      const text = await readFile(v.notePath(id), 'utf8')
      expect(parseNote(text).meta).toMatchObject({ title: 'untitled', deleted: false })
      const again = new VaultService(root)
      await again.init()
      expect(again.getTree().notes).toEqual([{ id, title: 'untitled', children: [] }])
    })

    it('nests a child note inside its parent folder', async () => {
      const v = new VaultService(root)
      await v.init()
      const parent = await v.createItem('note')
      const child = await v.createItem('note', parent)
      expect(v.notePath(child)).toBe(join(root, 'notes', parent, child, 'main.md'))
      expect(v.getTree().notes[0].children.map((n) => n.id)).toEqual([child])
      const again = new VaultService(root)
      await again.init()
      expect(again.getIndex()[child].parent).toBe(parent)
    })

    it('creates a diagram folder with a valid empty scene and metadata', async () => {
      const v = new VaultService(root)
      await v.init()
      const first = await v.createItem('diagram')
      const second = await v.createItem('diagram')
      expect(v.getIndex()[second].title).toBe('untitled (1)')
      expect(JSON.parse(await readFile(v.diagramPath(first), 'utf8'))).toMatchObject({
        type: 'excalidraw',
        elements: []
      })
      expect(JSON.parse(await readFile(v.diagramMetaPath(first), 'utf8'))).toMatchObject({
        name: 'untitled',
        isDeleted: false,
        deletedDate: null
      })
      const again = new VaultService(root)
      await again.init()
      expect(again.getTree().diagrams.map((d) => d.title)).toEqual(['untitled', 'untitled (1)'])
    })

    it('rejects missing or deleted parents and diagram parents', async () => {
      await note(['gone'], 'Gone', { deleted: true, at: '2026-11-28T02:08:00+08:00' })
      const v = new VaultService(root)
      await v.init()
      const d = await v.createItem('diagram')
      await expect(v.createItem('note', 'nope')).rejects.toThrow()
      await expect(v.createItem('note', 'gone')).rejects.toThrow()
      await expect(v.createItem('note', d)).rejects.toThrow()
      await expect(v.createItem('diagram', 'gone')).rejects.toThrow()
    })

    it('reuses untitled once the existing one is trashed', async () => {
      await note(['a'], 'untitled', { deleted: true, at: '2026-11-28T02:08:00+08:00' })
      const v = new VaultService(root)
      await v.init()
      const id = await v.createItem('note')
      expect(v.getIndex()[id].title).toBe('untitled')
    })
  })

  describe('getHome', () => {
    async function stamped(path: string[], title: string, at: string): Promise<void> {
      const dir = join(root, 'notes', ...path)
      await mkdir(dir, { recursive: true })
      await writeFile(
        join(dir, 'main.md'),
        serializeNote({ title, deleted: false, lastUpdatedAt: at }, '')
      )
    }

    it('lists notes newest first with parent title and sub-page count', async () => {
      await stamped(['atlas'], 'Project Atlas', '2026-11-20T00:00:00Z')
      await stamped(['atlas', 'arch'], 'Architecture', '2026-11-28T01:00:00Z')
      await stamped(['atlas', 'arch', 'deep'], 'Deep', '2026-11-10T00:00:00Z')
      await stamped(['solo'], 'Solo', '2026-11-27T00:00:00Z')
      const v = new VaultService(root)
      await v.init()
      const { recentNotes } = v.getHome()
      expect(recentNotes.map((n) => n.title)).toEqual([
        'Architecture',
        'Solo',
        'Project Atlas',
        'Deep'
      ])
      expect(recentNotes[0]).toMatchObject({ parentTitle: 'Project Atlas', subPageCount: 1 })
      expect(recentNotes[2]).toMatchObject({ parentTitle: null, subPageCount: 2 })
      expect(recentNotes[1]).toMatchObject({ parentTitle: null, subPageCount: 0 })
    })

    it('skips deleted items, does not count deleted sub-pages, and honours the limit', async () => {
      await stamped(['a'], 'A', '2026-11-20T00:00:00Z')
      await stamped(['a', 'b'], 'B', '2026-11-21T00:00:00Z')
      await note(['a', 'gone'], 'Gone', { deleted: true, at: '2026-11-22T00:00:00Z' })
      await diagram('d1', { name: 'Flow', lastModified: '2026-11-25T00:00:00Z' })
      await diagram('d2', { name: 'Old', isDeleted: true, deletedDate: '2026-11-01T00:00:00Z' })
      const v = new VaultService(root)
      await v.init()
      const home = v.getHome()
      expect(home.recentNotes.map((n) => n.title)).toEqual(['B', 'A'])
      expect(home.recentNotes[1].subPageCount).toBe(1)
      expect(home.recentDiagrams.map((d) => d.title)).toEqual(['Flow'])
      expect(v.getHome(1).recentNotes).toHaveLength(1)
    })

    it('falls back to the file time when a note has no lastUpdatedAt', async () => {
      const dir = join(root, 'notes', 'x')
      await mkdir(dir, { recursive: true })
      await writeFile(join(dir, 'main.md'), '---\ntitle: "X"\n---\nbody')
      const v = new VaultService(root)
      await v.init()
      const at = Date.parse(v.getIndex().x.lastUpdatedAt ?? '')
      expect(Math.abs(Date.now() - at)).toBeLessThan(60_000)
    })
  })
})
