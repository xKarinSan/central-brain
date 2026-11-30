import { access, mkdtemp, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { atomicWrite } from './atomicWrite'
import { parseNote, serializeNote } from './frontmatter'
import { TrashService } from './TrashService'
import { VaultService } from './VaultService'

let root: string
let vault: VaultService
let trash: TrashService

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cb-trash-'))
  vault = new VaultService(root)
  await vault.init()
  trash = new TrashService(vault)
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const exists = (path: string): Promise<boolean> =>
  access(path).then(
    () => true,
    () => false
  )

/** Reopens the vault from disk only, as after a restart with a deleted index. */
async function reopen(): Promise<VaultService> {
  await rm(join(root, '.central-brain', 'index.json'), { force: true })
  const fresh = new VaultService(root)
  await fresh.init()
  return fresh
}

/** a -> b -> c, plus a sibling d under a. */
async function family(): Promise<{ a: string; b: string; c: string; d: string }> {
  const a = await vault.createItem('note')
  const b = await vault.createItem('note', a)
  const c = await vault.createItem('note', b)
  const d = await vault.createItem('note', a)
  return { a, b, c, d }
}

describe('trash', () => {
  it('cascades to all descendants with one shared deletedAt', async () => {
    const { a, b, c, d } = await family()
    await trash.trash(a)
    const idx = vault.getIndex()
    for (const id of [a, b, c, d]) expect(idx[id].deleted).toBe(true)
    expect(new Set([a, b, c, d].map((id) => idx[id].deletedAt)).size).toBe(1)
    expect(vault.getTree().notes).toEqual([])
    expect(vault.getTree().archivedCount).toBe(1)
  })

  it('writes the deleted state into the note files so a rebuild restores it', async () => {
    const { a, c } = await family()
    await trash.trash(a)
    const meta = parseNote(await readFile(vault.notePath(c), 'utf8')).meta
    expect(meta.deleted).toBe(true)
    expect(meta.deletedAt).toBe(vault.getIndex()[a].deletedAt)
    const fresh = await reopen()
    expect(fresh.getTree().archivedCount).toBe(1)
    expect(fresh.getTree().notes).toEqual([])
  })

  it('trashing a child leaves the parent and siblings alone', async () => {
    const { a, b, d } = await family()
    await trash.trash(b)
    const tree = vault.getTree()
    expect(tree.notes[0].id).toBe(a)
    expect(tree.notes[0].children.map((n) => n.id)).toEqual([d])
    expect(tree.archivedCount).toBe(1)
  })

  it('keeps note files, including images, on disk', async () => {
    const { a } = await family()
    await trash.trash(a)
    expect(await exists(vault.notePath(a))).toBe(true)
  })

  it('rejects unknown ids and items already in the trash', async () => {
    const { a } = await family()
    await expect(trash.trash('../../etc')).rejects.toThrow()
    await trash.trash(a)
    await expect(trash.trash(a)).rejects.toThrow()
  })

  it('does not change a note title or body', async () => {
    const a = await vault.createItem('note')
    await trash.trash(a)
    const parsed = parseNote(await readFile(vault.notePath(a), 'utf8'))
    expect(parsed.meta.title).toBe('untitled')
    expect(parsed.body).toBe('')
  })
})

describe('restore', () => {
  it('brings back the whole subtree', async () => {
    const { a, b, c, d } = await family()
    await trash.trash(a)
    await trash.restore(a)
    for (const id of [a, b, c, d]) expect(vault.getIndex()[id].deleted).toBe(false)
    expect(vault.getTree().archivedCount).toBe(0)
    expect(
      vault
        .getTree()
        .notes[0].children.map((n) => n.id)
        .sort()
    ).toEqual([b, d].sort())
    const fresh = await reopen()
    expect(fresh.getTree()).toEqual(vault.getTree())
  })

  it('also restores a child that was trashed on its own before its parent', async () => {
    const { a, b, c } = await family()
    await trash.trash(b)
    await trash.trash(a)
    expect(vault.getTree().archivedCount).toBe(2) // a, and b which keeps its own row
    expect(
      trash
        .listArchived()
        .map((r) => r.id)
        .sort()
    ).toEqual([a, b].sort())
    await trash.restore(a)
    for (const id of [a, b, c]) expect(vault.getIndex()[id].deleted).toBe(false)
    expect(vault.getTree().archivedCount).toBe(0)
  })

  it('restoring a child whose parent is still trashed restores the path to it only', async () => {
    const { a, b, c, d } = await family()
    await trash.trash(b)
    await trash.trash(a)
    await trash.restore(b)
    const idx = vault.getIndex()
    expect(idx[a].deleted).toBe(false)
    expect(idx[b].deleted).toBe(false)
    expect(idx[c].deleted).toBe(false)
    expect(idx[d].deleted).toBe(true) // sibling stays in the trash
    expect(vault.getTree().notes[0].children.map((n) => n.id)).toEqual([b])
    expect(trash.listArchived().map((r) => r.id)).toEqual([d]) // and keeps its own row
  })

  it('rejects items that are not in the trash', async () => {
    const { a } = await family()
    await expect(trash.restore(a)).rejects.toThrow()
  })
})

describe('purge removes the child link from the parent', () => {
  it('drops only the purged child line and keeps the rest and lastUpdatedAt', async () => {
    const { a, b, d } = await family()
    await new Promise((r) => setTimeout(r, 5))
    const link = (id: string, t: string): string => `[${t}](./${id}/main.md)`
    const file = vault.notePath(a)
    const { meta } = parseNote(await readFile(file, 'utf8'))
    const body = `Intro.

${link(b, 'B')}

${link(d, 'D')}

Outro.
`
    await atomicWrite(file, serializeNote(meta, body))

    await trash.trash(b)
    expect(parseNote(await readFile(file, 'utf8')).body).toBe(body) // trashed: link stays

    await trash.purge(b)
    const after = parseNote(await readFile(file, 'utf8'))
    expect(after.body).toBe(`Intro.

${link(d, 'D')}

Outro.
`)
    expect(after.meta.lastUpdatedAt).toBe(meta.lastUpdatedAt)
    expect((await reopen()).getIndex()[a].title).toBe(meta.title)
  })

  it('leaves a parent without a link untouched', async () => {
    const { a, d } = await family()
    const before = await readFile(vault.notePath(a), 'utf8')
    await trash.trash(d)
    await trash.purge(d)
    expect(await readFile(vault.notePath(a), 'utf8')).toBe(before)
  })
})

describe('purge', () => {
  it('removes the folder and all descendants from disk and the index', async () => {
    const { a, b, c } = await family()
    const dir = vault.noteDir(a)
    await trash.trash(a)
    await trash.purge(a)
    expect(await exists(dir)).toBe(false)
    expect(Object.keys(vault.getIndex())).toEqual([])
    expect(vault.getIndex()[b]).toBeUndefined()
    expect(vault.getIndex()[c]).toBeUndefined()
    expect(vault.getTree().archivedCount).toBe(0)
    const fresh = await reopen()
    expect(fresh.getTree().notes).toEqual([])
  })

  it('purging a nested child leaves its trashed parent in place', async () => {
    const { a, b, d } = await family()
    await trash.trash(b)
    await trash.trash(a)
    await trash.purge(b)
    expect(vault.getIndex()[b]).toBeUndefined()
    expect(vault.getIndex()[d].deleted).toBe(true)
    expect(await exists(vault.notePath(a))).toBe(true)
  })

  it('refuses to purge an item that is not in the trash', async () => {
    const { a } = await family()
    await expect(trash.purge(a)).rejects.toThrow()
    expect(await exists(vault.notePath(a))).toBe(true)
  })

  it('rejects ids that are not in the index, so paths cannot escape the vault', async () => {
    await expect(trash.purge('../notes')).rejects.toThrow()
    await expect(trash.purge('..')).rejects.toThrow()
  })
})

describe('diagrams', () => {
  it('trash, restore and purge go through metadata.json', async () => {
    const id = await vault.createItem('diagram')
    await trash.trash(id)
    const meta = JSON.parse(await readFile(vault.diagramMetaPath(id), 'utf8'))
    expect(meta).toMatchObject({ isDeleted: true, name: 'untitled' })
    expect(typeof meta.deletedDate).toBe('string')
    expect(vault.getTree().diagrams).toEqual([])
    expect((await reopen()).getTree().archivedCount).toBe(1)

    await trash.restore(id)
    expect(JSON.parse(await readFile(vault.diagramMetaPath(id), 'utf8'))).toMatchObject({
      isDeleted: false,
      deletedDate: null
    })
    expect(vault.getTree().diagrams).toMatchObject([{ id, title: 'untitled' }])

    await trash.trash(id)
    await trash.purge(id)
    expect(await exists(vault.diagramDir(id))).toBe(false)
  })
})

describe('listArchived', () => {
  it('lists roots only, with parent path, sub-page count and newest deletion first', async () => {
    const { b, c } = await family()
    const solo = await vault.createItem('note')
    const diagram = await vault.createItem('diagram')
    await trash.trash(c)
    await new Promise((r) => setTimeout(r, 5))
    await trash.trash(diagram)
    await new Promise((r) => setTimeout(r, 5))
    await trash.trash(b) // b has no live descendants left; c is already archived on its own
    await new Promise((r) => setTimeout(r, 5))
    await trash.trash(solo)

    const rows = trash.listArchived()
    expect(rows.map((r) => r.id)).toEqual([solo, b, diagram, c])
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]))
    expect(byId[b]).toMatchObject({ parentPath: ['untitled'], subPageCount: 1, type: 'note' })
    expect(byId[c]).toMatchObject({ parentPath: ['untitled', 'untitled (1)'], subPageCount: 0 })
    // a diagram sits in its own auto-created project, which is its parent
    expect(byId[diagram]).toMatchObject({
      type: 'diagram',
      parentPath: ['untitled'],
      subPageCount: 0
    })
    expect(byId[solo].parentPath).toEqual([])
  })

  it('filters by type', async () => {
    const note = await vault.createItem('note')
    const diagram = await vault.createItem('diagram')
    await trash.trash(note)
    await trash.trash(diagram)
    expect(trash.listArchived('notes').map((r) => r.id)).toEqual([note])
    expect(trash.listArchived('diagrams').map((r) => r.id)).toEqual([diagram])
    expect(trash.listArchived('all')).toHaveLength(2)
  })
})

describe('concurrency', () => {
  it('serializes overlapping trash and create calls', async () => {
    const { a } = await family()
    const [, created] = await Promise.all([trash.trash(a), vault.createItem('note')])
    expect(vault.getIndex()[created].deleted).toBe(false)
    expect(vault.getIndex()[a].deleted).toBe(true)
  })
})
