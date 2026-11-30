import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { serializeDiagramMeta, type DiagramMeta } from './diagramMeta'
import { ProjectService } from './ProjectService'
import { TrashService } from './TrashService'
import { VaultService } from './VaultService'

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cb-project-'))
})
afterEach(() => rm(root, { recursive: true, force: true }))

const exists = (path: string): Promise<boolean> =>
  access(path).then(
    () => true,
    () => false
  )

const SCENE = '{"type":"excalidraw","version":2,"elements":[],"appState":{},"files":{}}'

/** A diagram folder as an older version wrote it: no projectId in its metadata. */
async function legacyDiagram(id: string, meta: Partial<DiagramMeta> | null = {}): Promise<void> {
  const dir = join(root, 'diagrams', id)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'main.excalidraw'), SCENE)
  if (meta === null) return
  await writeFile(
    join(dir, 'metadata.json'),
    serializeDiagramMeta({
      name: id,
      isDeleted: false,
      lastModified: '2026-11-01T00:00:00.000Z',
      deletedDate: null,
      ...meta
    })
  )
}

const open = async (): Promise<VaultService> => {
  const vault = new VaultService(root)
  await vault.init()
  return vault
}

const projects = (vault: VaultService): { id: string; title: string }[] =>
  Object.entries(vault.getIndex())
    .filter(([, item]) => item.type === 'project')
    .map(([id, item]) => ({ id, title: item.title }))

describe('opening a vault from before projects existed', () => {
  it('gives each diagram its own project, named after it, and saves the link', async () => {
    await legacyDiagram('d1', { name: 'Roadmap' })
    await legacyDiagram('d2', { name: 'Flow' })
    const vault = await open()

    expect(
      projects(vault)
        .map((p) => p.title)
        .sort()
    ).toEqual(['Flow', 'Roadmap'])
    for (const id of ['d1', 'd2']) {
      const parent = vault.getIndex()[id].parent!
      expect(vault.getIndex()[parent]).toMatchObject({ type: 'project', deleted: false })
      const saved = JSON.parse(await readFile(vault.diagramMetaPath(id), 'utf8'))
      expect(saved.projectId).toBe(parent)
      expect(JSON.parse(await readFile(vault.projectMetaPath(parent), 'utf8'))).toMatchObject({
        name: vault.getIndex()[id].title,
        description: '',
        parent: null,
        isDeleted: false
      })
    }
  })

  it('numbers projects when two diagrams share a name', async () => {
    await legacyDiagram('d1', { name: 'Same' })
    await legacyDiagram('d2', { name: 'Same' })
    const vault = await open()
    expect(
      projects(vault)
        .map((p) => p.title)
        .sort()
    ).toEqual(['Same', 'Same (2)'])
  })

  it('changes nothing the second time, and never touches the scene file', async () => {
    await legacyDiagram('d1', { name: 'Roadmap' })
    const first = await open()
    const before = projects(first)
    const meta = await readFile(first.diagramMetaPath('d1'), 'utf8')

    const second = await open()
    expect(projects(second)).toEqual(before)
    expect(await readFile(second.diagramMetaPath('d1'), 'utf8')).toBe(meta)
    expect(await readFile(second.diagramPath('d1'), 'utf8')).toBe(SCENE)
  })

  it('also covers a missing metadata.json and a projectId that points nowhere', async () => {
    await legacyDiagram('bare', null)
    await legacyDiagram('lost', { name: 'Lost', projectId: 'no-such-project' })
    const vault = await open()
    for (const id of ['bare', 'lost']) {
      expect(vault.getIndex()[vault.getIndex()[id].parent!]).toMatchObject({ type: 'project' })
    }
    expect(vault.getIndex().lost.parent).not.toBe('no-such-project')
  })

  it('keeps a trashed diagram trashed, in a live project, so Archived still shows the diagram', async () => {
    await legacyDiagram('old', {
      name: 'Old',
      isDeleted: true,
      deletedDate: '2026-11-01T00:00:00.000Z'
    })
    const vault = await open()
    const project = vault.getIndex().old.parent!
    expect(vault.getIndex()[project].deleted).toBe(false)
    expect(vault.getIndex().old).toMatchObject({
      deleted: true,
      deletedAt: '2026-11-01T00:00:00.000Z'
    })
    expect(vault.getTree().archivedCount).toBe(1)
  })

  it('waits for the next open: a rescan while the app runs does not migrate', async () => {
    const vault = await open()
    await legacyDiagram('late', { name: 'Late' })
    await vault.refresh()
    expect(vault.getIndex().late.parent).toBeNull()
    expect(projects(vault)).toEqual([])
    expect(vault.getTree().diagrams).toMatchObject([{ id: 'late', projectId: null }])

    const reopened = await open()
    expect(reopened.getIndex()[reopened.getIndex().late.parent!]).toMatchObject({
      type: 'project',
      title: 'Late'
    })
  })
})

describe('creating projects and diagrams', () => {
  it('creates a project, and nested projects, with an empty description', async () => {
    const vault = await open()
    const a = await vault.createItem('project')
    const b = await vault.createItem('project', a)
    expect(vault.getIndex()[a]).toMatchObject({ type: 'project', title: 'untitled', parent: null })
    expect(vault.getIndex()[b]).toMatchObject({ type: 'project', parent: a })
    expect(JSON.parse(await readFile(vault.projectMetaPath(b), 'utf8'))).toMatchObject({
      description: '',
      parent: a
    })
  })

  it('puts a new diagram in the given project', async () => {
    const vault = await open()
    const project = await vault.createItem('project')
    const diagram = await vault.createItem('diagram', project)
    expect(vault.getIndex()[diagram].parent).toBe(project)
    expect(JSON.parse(await readFile(vault.diagramMetaPath(diagram), 'utf8')).projectId).toBe(
      project
    )
    expect(projects(vault)).toHaveLength(1)
  })

  it('gives a diagram made outside any project a project of its own', async () => {
    const vault = await open()
    const diagram = await vault.createItem('diagram')
    const parent = vault.getIndex()[diagram].parent!
    expect(vault.getIndex()[parent]).toMatchObject({ type: 'project', title: 'untitled' })
    const again = await vault.createItem('diagram')
    expect(vault.getIndex()[vault.getIndex()[again].parent!].title).toBe('untitled (1)')
  })

  it('rejects parents of the wrong kind or in the trash', async () => {
    const vault = await open()
    const note = await vault.createItem('note')
    const project = await vault.createItem('project')
    await expect(vault.createItem('diagram', note)).rejects.toThrow()
    await expect(vault.createItem('project', note)).rejects.toThrow()
    await expect(vault.createItem('note', project)).rejects.toThrow()
    await new TrashService(vault).trash(project)
    await expect(vault.createItem('diagram', project)).rejects.toThrow()
  })
})

describe('project name and description', () => {
  it('saves both and keeps them after reopening', async () => {
    const vault = await open()
    const id = await vault.createItem('project')
    const service = new ProjectService(vault)
    await service.update(id, { name: '  Q4 planning ', description: 'Diagrams for the Q4 plan' })

    expect(await service.read(id)).toEqual({
      id,
      name: 'Q4 planning',
      description: 'Diagrams for the Q4 plan',
      deleted: false
    })
    const reopened = await open()
    expect(await new ProjectService(reopened).read(id)).toMatchObject({
      name: 'Q4 planning',
      description: 'Diagrams for the Q4 plan'
    })
    expect(reopened.getIndex()[id].title).toBe('Q4 planning')
  })

  it('treats the description as optional and changes only what is given', async () => {
    const vault = await open()
    const id = await vault.createItem('project')
    const service = new ProjectService(vault)
    await service.update(id, { description: 'About' })
    await service.update(id, { name: 'Renamed' })
    expect(await service.read(id)).toMatchObject({ name: 'Renamed', description: 'About' })
    await service.update(id, { description: '' })
    expect((await service.read(id)).description).toBe('')
  })

  it('rejects an empty name, an over-long description and a non-project', async () => {
    const vault = await open()
    const id = await vault.createItem('project')
    const note = await vault.createItem('note')
    const service = new ProjectService(vault)
    await expect(service.update(id, { name: '   ' })).rejects.toThrow()
    await expect(service.update(id, { description: 'x'.repeat(5001) })).rejects.toThrow()
    await expect(service.read(note)).rejects.toThrow()
  })
})

describe('the tree and the trash', () => {
  it('builds nested projects with their diagrams, and files strays at the top', async () => {
    const vault = await open()
    const a = await vault.createItem('project')
    const b = await vault.createItem('project', a)
    const d1 = await vault.createItem('diagram', a)
    const d2 = await vault.createItem('diagram', b)
    await legacyDiagram('stray', { name: 'Stray' })
    await vault.refresh()

    const tree = vault.getTree()
    expect(tree.projects).toHaveLength(1)
    expect(tree.projects[0]).toMatchObject({ id: a, diagrams: [{ id: d1 }] })
    expect(tree.projects[0].children).toMatchObject([{ id: b, diagrams: [{ id: d2 }] }])
    expect(tree.diagrams.find((d) => d.id === 'stray')?.projectId).toBeNull()
    expect(tree.diagrams).toHaveLength(3)
  })

  it('trashes a project with everything inside, restores it, and purges it from disk', async () => {
    const vault = await open()
    const trash = new TrashService(vault)
    const a = await vault.createItem('project')
    const b = await vault.createItem('project', a)
    const d = await vault.createItem('diagram', b)

    await trash.trash(a)
    expect([a, b, d].map((id) => vault.getIndex()[id].deleted)).toEqual([true, true, true])
    expect(vault.getTree().projects).toEqual([])
    expect(vault.getTree().diagrams).toEqual([])
    expect(trash.listArchived().map((r) => r.id)).toEqual([a]) // one row for the whole project
    expect(trash.listArchived('diagrams').map((r) => r.id)).toEqual([a])
    expect(trash.listArchived('notes')).toEqual([])

    await trash.restore(a)
    expect([a, b, d].map((id) => vault.getIndex()[id].deleted)).toEqual([false, false, false])

    await trash.trash(a)
    await trash.purge(a)
    for (const id of [a, b]) expect(await exists(vault.projectDir(id))).toBe(false)
    expect(await exists(vault.diagramDir(d))).toBe(false)
    expect(Object.keys(vault.getIndex())).toEqual([])
  })

  it('restoring a diagram from a trashed project brings the project back with it', async () => {
    const vault = await open()
    const trash = new TrashService(vault)
    const p = await vault.createItem('project')
    const d = await vault.createItem('diagram', p)
    await trash.trash(p)
    await trash.restore(d)
    expect(vault.getIndex()[p].deleted).toBe(false)
    expect(vault.getIndex()[d].deleted).toBe(false)
  })

  it('survives a reopen with the index deleted', async () => {
    const vault = await open()
    const p = await vault.createItem('project')
    const d = await vault.createItem('diagram', p)
    await new ProjectService(vault).update(p, { name: 'Keep me' })
    await rm(join(root, '.central-brain', 'index.json'))
    const again = await open()
    expect(again.getIndex()[p]).toMatchObject({ type: 'project', title: 'Keep me' })
    expect(again.getIndex()[d].parent).toBe(p)
  })

  it('ignores project loops and parents that no longer exist', async () => {
    const vault = await open()
    const a = await vault.createItem('project')
    const b = await vault.createItem('project', a)
    // edited outside the app: a now sits inside b, and b's parent folder is gone
    const meta = JSON.parse(await readFile(vault.projectMetaPath(a), 'utf8'))
    await writeFile(vault.projectMetaPath(a), JSON.stringify({ ...meta, parent: b }))
    const again = await open()
    expect(again.descendantIds(a).length).toBeLessThan(5) // terminates
    expect(again.getTree().projects.length).toBeGreaterThan(0)
  })
})
