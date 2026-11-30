import { access, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NoteService } from './NoteService'
import { ProjectService } from './ProjectService'
import { TrashService } from './TrashService'
import { VaultOperations } from './VaultOperations'
import { VaultService } from './VaultService'

let root: string
let vault: VaultService
let notes: NoteService
let ops: VaultOperations
let trash: TrashService

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cb-ops-'))
  vault = new VaultService(root)
  await vault.init()
  notes = new NoteService(vault)
  ops = new VaultOperations(vault)
  trash = new TrashService(vault)
})
afterEach(() => rm(root, { recursive: true, force: true }))

const exists = (path: string): Promise<boolean> =>
  access(path).then(
    () => true,
    () => false
  )

const link = (id: string, title: string): string => `[${title}](./${id}/main.md)`

/** A note with the given title whose body links to the children (so they look like real child pages). */
async function note(title: string, parent?: string): Promise<string> {
  const id = await vault.createItem('note', parent)
  await notes.save(id, '', title)
  if (parent) {
    const body = (await notes.read(parent)).markdown
    await notes.save(parent, `${body}${body ? '\n\n' : ''}${link(id, title)}\n`)
  }
  return id
}

const body = async (id: string): Promise<string> => (await notes.read(id)).markdown

/** The index as a fresh start would see it: it must match what the operations left in memory. */
async function expectDiskMatchesIndex(): Promise<void> {
  const fresh = new VaultService(root)
  await fresh.init()
  const strip = (v: VaultService): Record<string, unknown> =>
    Object.fromEntries(
      Object.entries(v.getIndex()).map(([id, e]) => [id, { ...e, lastUpdatedAt: undefined }])
    )
  expect(strip(fresh)).toEqual(strip(vault))
}

describe('move a note', () => {
  it('moves the folder with its children, and swaps the child links', async () => {
    const a = await note('A')
    const b = await note('B')
    const c = await note('C', a)
    const d = await note('D', c)
    await writeFile(join(vault.noteDir(c), 'comments.json'), '{"threads":[]}')

    await ops.move(c, b)

    expect(vault.getIndex()[c].parent).toBe(b)
    expect(vault.getIndex()[d].parent).toBe(c)
    expect(await exists(join(root, 'notes', a, c))).toBe(false)
    expect(await exists(join(root, 'notes', b, c, 'main.md'))).toBe(true)
    expect(await exists(join(root, 'notes', b, c, d, 'main.md'))).toBe(true)
    expect(await exists(join(root, 'notes', b, c, 'comments.json'))).toBe(true)
    expect(await body(a)).not.toContain(c)
    expect(await body(b)).toContain(link(c, 'C'))
    expect(await body(c)).toContain(link(d, 'D'))
    await expectDiskMatchesIndex()
  })

  it('moves to the top level, and back', async () => {
    const a = await note('A')
    const b = await note('B', a)
    await ops.move(b, null)
    expect(vault.getIndex()[b].parent).toBeNull()
    expect(await exists(join(root, 'notes', b, 'main.md'))).toBe(true)
    expect(await body(a)).not.toContain(b)
    await ops.move(b, a)
    expect(await body(a)).toContain(link(b, 'B'))
    await expectDiskMatchesIndex()
  })

  it('does nothing when the parent is unchanged', async () => {
    const a = await note('A')
    const b = await note('B', a)
    const before = await body(a)
    await ops.move(b, a)
    expect(await body(a)).toBe(before)
  })

  it('refuses itself, its own descendants, other kinds, and trashed items', async () => {
    const a = await note('A')
    const b = await note('B', a)
    const c = await note('C', b)
    const project = await vault.createItem('project')
    const other = await note('Other')
    await expect(ops.move(a, a)).rejects.toThrow()
    await expect(ops.move(a, c)).rejects.toThrow()
    await expect(ops.move(a, project)).rejects.toThrow()
    await trash.trash(other)
    await expect(ops.move(a, other)).rejects.toThrow()
    await expect(ops.move(other, null)).rejects.toThrow()
    expect(vault.getIndex()[a].parent).toBeNull()
    await expect(ops.move('nope', null)).rejects.toThrow()
  })
})

describe('move a diagram or a project', () => {
  it('moves a diagram between projects without touching its scene', async () => {
    const p1 = await vault.createItem('project')
    const p2 = await vault.createItem('project')
    const d = await vault.createItem('diagram', p1)
    const scene = await readFile(vault.diagramPath(d), 'utf8')

    await ops.move(d, p2)

    expect(vault.getIndex()[d].parent).toBe(p2)
    expect(JSON.parse(await readFile(vault.diagramMetaPath(d), 'utf8')).projectId).toBe(p2)
    expect(await readFile(vault.diagramPath(d), 'utf8')).toBe(scene)
    expect(vault.getTree().projects.find((p) => p.id === p2)?.diagrams).toHaveLength(1)
    await expectDiskMatchesIndex()
  })

  it('keeps a diagram in a project, and refuses notes and trashed projects as targets', async () => {
    const p = await vault.createItem('project')
    const d = await vault.createItem('diagram', p)
    const n = await note('N')
    const gone = await vault.createItem('project')
    await trash.trash(gone)
    await expect(ops.move(d, null)).rejects.toThrow()
    await expect(ops.move(d, n)).rejects.toThrow()
    await expect(ops.move(d, gone)).rejects.toThrow()
    expect(vault.getIndex()[d].parent).toBe(p)
  })

  it('moves a project under another and to the top, and refuses cycles', async () => {
    const a = await vault.createItem('project')
    const b = await vault.createItem('project')
    const c = await vault.createItem('project', b)
    await ops.move(b, a)
    expect(vault.getIndex()[b].parent).toBe(a)
    expect(JSON.parse(await readFile(vault.projectMetaPath(b), 'utf8')).parent).toBe(a)
    await expect(ops.move(a, c)).rejects.toThrow()
    await expect(ops.move(a, a)).rejects.toThrow()
    await ops.move(c, null)
    expect(vault.getIndex()[c].parent).toBeNull()
    await expectDiskMatchesIndex()
  })
})

describe('duplicate a note', () => {
  it('copies the page and its live children under new ids and leaves the original alone', async () => {
    const parent = await note('Parent')
    const a = await note('A', parent)
    const b = await note('B', a)
    const dead = await note('Dead', a)
    await mkdir(join(vault.noteDir(a), 'files'), { recursive: true })
    await writeFile(join(vault.noteDir(a), 'files', 'x.png'), 'img')
    await writeFile(join(vault.noteDir(a), 'comments.json'), '{"threads":[]}')
    await trash.trash(dead)
    const originalBody = await body(a)

    const copy = await ops.duplicate(a)

    expect(copy).not.toBe(a)
    expect(vault.getIndex()[copy]).toMatchObject({
      type: 'note',
      title: 'A copy',
      parent,
      deleted: false
    })
    const copies = Object.entries(vault.getIndex()).filter(([, e]) => e.parent === copy)
    expect(copies).toHaveLength(1) // only the live child
    const [childCopy] = copies[0]
    expect([a, b, dead]).not.toContain(childCopy)
    expect(vault.getIndex()[childCopy].title).toBe('B')

    const copyBody = await body(copy)
    expect(copyBody).toContain(link(childCopy, 'B'))
    expect(copyBody).not.toContain(b)
    expect(copyBody).not.toContain(dead)
    expect(await exists(join(vault.noteDir(copy), 'files', 'x.png'))).toBe(true)
    expect(await exists(join(vault.noteDir(copy), 'comments.json'))).toBe(true)

    // the original is untouched
    expect(await body(a)).toBe(originalBody)
    expect(vault.getIndex()[b].parent).toBe(a)
    // the parent links to the copy, right after the original
    const parentBody = await body(parent)
    expect(parentBody.indexOf(link(copy, 'A copy'))).toBeGreaterThan(
      parentBody.indexOf(link(a, 'A'))
    )
    await expectDiskMatchesIndex()
  })

  it('is not in the trash even if the original once was restored', async () => {
    const a = await note('A')
    await trash.trash(a)
    await expect(ops.duplicate(a)).rejects.toThrow()
    await trash.restore(a)
    const copy = await ops.duplicate(a)
    expect(vault.getIndex()[copy].deleted).toBe(false)
    expect(vault.getIndex()[copy].deletedAt).toBeUndefined()
  })
})

describe('duplicate a diagram', () => {
  it('makes an independent copy in the same project', async () => {
    const p = await vault.createItem('project')
    const d = await vault.createItem('diagram', p)
    await writeFile(join(vault.diagramDir(d), 'thumbnail.svg'), '<svg/>')

    const copy = await ops.duplicate(d)

    expect(copy).not.toBe(d)
    expect(vault.getIndex()[copy]).toMatchObject({
      type: 'diagram',
      parent: p,
      title: 'untitled copy',
      deleted: false
    })
    expect(JSON.parse(await readFile(vault.diagramMetaPath(copy), 'utf8'))).toMatchObject({
      name: 'untitled copy',
      projectId: p,
      isDeleted: false
    })
    expect(await readFile(vault.diagramPath(copy), 'utf8')).toBe(
      await readFile(vault.diagramPath(d), 'utf8')
    )
    expect(await exists(join(vault.diagramDir(copy), 'thumbnail.svg'))).toBe(true)

    // editing the copy does not change the original
    await writeFile(vault.diagramPath(copy), '{"type":"excalidraw","elements":[1],"version":2}')
    expect(await readFile(vault.diagramPath(d), 'utf8')).not.toContain('"elements":[1]')
    await expectDiskMatchesIndex()
  })
})

describe('duplicate a project', () => {
  it('copies sub-projects and live diagrams, with the description, under new ids', async () => {
    const p = await vault.createItem('project')
    await new ProjectService(vault).update(p, { name: 'Plan', description: 'Q4 diagrams' })
    const sub = await vault.createItem('project', p)
    const d1 = await vault.createItem('diagram', p)
    const d2 = await vault.createItem('diagram', sub)
    const dead = await vault.createItem('diagram', p)
    await trash.trash(dead)

    const copy = await ops.duplicate(p)

    const entries = Object.entries(vault.getIndex())
    expect(vault.getIndex()[copy]).toMatchObject({
      type: 'project',
      title: 'Plan copy',
      parent: null
    })
    expect(await new ProjectService(vault).read(copy)).toMatchObject({ description: 'Q4 diagrams' })
    const inside = (id: string): [string, { title: string; type: string }][] =>
      entries.filter(([, e]) => e.parent === id)
    const copiedSub = inside(copy).find(([, e]) => e.type === 'project')!
    const copiedD1 = inside(copy).find(([, e]) => e.type === 'diagram')!
    expect(inside(copy)).toHaveLength(2) // the trashed diagram is left out
    expect(copiedSub[1].title).toBe(vault.getIndex()[sub].title)
    expect(inside(copiedSub[0])).toHaveLength(1)
    for (const id of [copiedSub[0], copiedD1[0], inside(copiedSub[0])[0][0]])
      expect([p, sub, d1, d2, dead]).not.toContain(id)

    // the original is untouched
    expect(vault.getIndex()[d1].parent).toBe(p)
    expect(vault.getIndex()[d2].parent).toBe(sub)
    expect(vault.getTree().projects).toHaveLength(2)
    await expectDiskMatchesIndex()
  })

  it('cleans up after itself when a copy fails part-way', async () => {
    const p = await vault.createItem('project')
    const d = await vault.createItem('diagram', p)
    await rm(vault.diagramDir(d), { recursive: true }) // the diagram folder vanished
    const before = Object.keys(vault.getIndex()).sort()
    await expect(ops.duplicate(p)).rejects.toThrow()
    expect(Object.keys(vault.getIndex()).sort()).toEqual(before)
    // nothing half-made is left on disk either
    expect((await readdir(join(root, 'projects'))).length).toBe(1)
  })
})
