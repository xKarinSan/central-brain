import { unzipSync } from 'fflate'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Api } from '../shared/api'
import { createSandbox, type Sandbox, type SandboxHooks } from './api'
import { createMemoryBackend, type FsBackend } from './idb'

/**
 * The real services (VaultService, NoteService...) running on the filesystem shim, through the
 * sandbox's `window.api`. This test project aliases fs/promises, path and crypto the way the
 * sandbox build does (see vitest.config.ts).
 */

interface Download {
  fileName: string
  data: Uint8Array | string
  mime: string
}

let backend: FsBackend
let downloads: Download[]
let printed: string[]
let sandbox: Sandbox
let api: Api

const hooks = (): SandboxHooks => ({
  download: (fileName, data, mime) => void downloads.push({ fileName, data, mime }),
  printNote: async (id) => void printed.push(id),
  printProject: async (id, children) => void printed.push(`${id}:${children ? 'all' : 'own'}`),
  info: { name: 'Central Brain', version: 'test', platform: 'linux' }
})

const SCENE = JSON.stringify({
  type: 'excalidraw',
  version: 2,
  elements: [],
  appState: {},
  files: {}
})

beforeEach(async () => {
  backend = createMemoryBackend()
  downloads = []
  printed = []
  sandbox = await createSandbox({ backend, hooks: hooks() })
  api = sandbox.api
})

describe('notes', () => {
  it('creates, names, saves and reads back a note', async () => {
    const first = await api.vault.create('note')
    const second = await api.vault.create('note')
    expect((await api.note.read(first)).title).toBe('untitled')
    expect((await api.note.read(second)).title).toBe('untitled (1)')

    await api.note.save(first, '# Hello\n\nworld', 'Greeting')
    expect(await api.note.read(first)).toMatchObject({
      title: 'Greeting',
      markdown: '# Hello\n\nworld',
      deleted: false
    })
    const tree = await api.vault.getTree()
    expect(tree.notes.map((n) => n.title).sort()).toEqual(['Greeting', 'untitled (1)'])
  })

  it('keeps a child page under its parent, and moves and duplicates it', async () => {
    const parent = await api.vault.create('note')
    const other = await api.vault.create('note')
    const child = await api.vault.create('note', parent)
    expect((await api.vault.getTree()).notes.find((n) => n.id === parent)!.children).toHaveLength(1)

    await api.vault.move(child, other)
    const tree = await api.vault.getTree()
    expect(tree.notes.find((n) => n.id === parent)!.children).toHaveLength(0)
    expect(tree.notes.find((n) => n.id === other)!.children.map((n) => n.id)).toEqual([child])

    const copy = await api.vault.duplicate(other)
    expect(copy).not.toBe(other)
    const copied = (await api.vault.getTree()).notes.find((n) => n.id === copy)!
    expect(copied.title).toBe(`${(await api.note.read(other)).title} copy`)
    expect(copied.children).toHaveLength(1)
    expect(copied.children[0].id).not.toBe(child)
  })

  it('stores an image and refuses a bad one', async () => {
    const id = await api.vault.create('note')
    const path = await api.note.addImage(id, new Uint8Array([1, 2, 3]), 'photo.PNG')
    expect(path).toMatch(/^files\/[0-9a-f-]+\.png$/)
    expect([...sandbox.fs.readBytesSync(`/vault/notes/${id}/${path}`)!]).toEqual([1, 2, 3])
    await expect(api.note.addImage(id, new Uint8Array([1]), 'notes.txt')).rejects.toThrow(
      /Unsupported image/
    )
  })

  it('saves and reads comments, and removes the file when there are none', async () => {
    const id = await api.vault.create('note')
    const comments = {
      threads: [
        {
          id: 't1',
          anchor: { quote: 'hi', prefix: '', suffix: '' },
          resolved: false,
          comments: [{ id: 'c1', body: 'nice', createdAt: new Date().toISOString() }]
        }
      ]
    }
    await api.note.saveComments(id, comments)
    expect((await api.note.readComments(id)).threads).toHaveLength(1)
    await api.note.saveComments(id, { threads: [] })
    expect(sandbox.fs.existsSync(`/vault/notes/${id}/comments.json`)).toBe(false)
  })
})

describe('trash', () => {
  it('trashes a parent with its child, lists it in Archived, restores both, then purges', async () => {
    const parent = await api.vault.create('note')
    const child = await api.vault.create('note', parent)
    await api.vault.trash(parent)
    expect((await api.vault.getTree()).notes).toHaveLength(0)
    expect((await api.note.read(child)).deleted).toBe(true)

    const archived = await api.vault.listArchived('all')
    expect(archived.map((a) => a.id)).toEqual([parent])
    expect(archived[0].subPageCount).toBe(1)

    await api.vault.restore(parent)
    expect((await api.vault.getTree()).notes[0].children.map((n) => n.id)).toEqual([child])

    await api.vault.trash(parent)
    await api.vault.purge(parent)
    expect(sandbox.fs.existsSync(`/vault/notes/${parent}`)).toBe(false)
    await expect(api.note.read(child)).rejects.toThrow(/Unknown note/)
  })
})

describe('diagrams and projects', () => {
  it('creates a diagram, saves a scene and a thumbnail, and renames it', async () => {
    const id = await api.vault.create('diagram')
    const { json } = await api.diagram.read(id)
    expect(JSON.parse(json).type).toBe('excalidraw')

    await api.diagram.save(id, SCENE, 'Roadmap', '<svg/>')
    expect((await api.diagram.read(id)).name).toBe('Roadmap')
    expect(await api.diagram.thumbnail(id)).toBe('<svg/>')
    await expect(api.diagram.save(id, 'not json')).rejects.toThrow(/Not an Excalidraw/)
    await expect(api.diagram.save(id, SCENE, '  ')).rejects.toThrow(/Invalid name/)

    const tree = await api.vault.getTree()
    expect(tree.diagrams.map((d) => d.title)).toEqual(['Roadmap'])
  })

  it('imports an .excalidraw file, and reports a bad one', async () => {
    const result = await api.diagram.import(SCENE, 'My plan.excalidraw')
    expect(result.status).toBe('imported')
    if (result.status === 'imported')
      expect((await api.diagram.read(result.id)).name).toBe('My plan')
    expect(await api.diagram.import('nope', 'x.excalidraw')).toEqual({
      status: 'invalid',
      fileName: 'x.excalidraw'
    })
    expect(await api.diagram.import(SCENE, 'x.png')).toEqual({
      status: 'invalid',
      fileName: 'x.png'
    })
  })

  it('imports a folder as nested projects, skipping a bad file', async () => {
    const result = await api.diagram.importMany({
      files: [],
      folders: [
        {
          name: 'Designs',
          files: [
            { name: 'Login.excalidraw', json: SCENE },
            { name: 'broken.excalidraw', json: 'nope' }
          ],
          folders: [{ name: 'Old', files: [{ name: 'v1.excalidraw', json: SCENE }], folders: [] }]
        }
      ]
    })
    expect(result.imported).toBe(2)
    expect(result.failed.map((f) => f.name)).toEqual(['broken.excalidraw'])
    expect(result.open?.kind).toBe('project')
    const tree = await api.vault.getTree()
    const designs = tree.projects.find((p) => p.title === 'Designs')
    expect(designs?.diagrams.map((d) => d.title)).toEqual(['Login'])
    expect(designs?.children.map((c) => c.title)).toEqual(['Old'])
  })

  it('plans a project PDF and prints it through the browser, or refuses when empty', async () => {
    const project = await api.vault.create('project')
    const sub = await api.vault.create('project', project)
    await expect(api.project.exportPdf(project, true)).rejects.toThrow(/no diagrams/)
    const own = await api.vault.create('diagram', project)
    const inSub = await api.vault.create('diagram', sub)
    await api.diagram.save(own, SCENE, 'Own')
    await api.diagram.save(inSub, SCENE, 'Inner')

    expect((await api.project.pdfPlan(project, true)).map((p) => p.diagramName)).toEqual([
      'Own',
      'Inner'
    ])
    expect((await api.project.pdfPlan(project, false)).map((p) => p.diagramName)).toEqual(['Own'])
    expect(await api.project.exportPdf(project, true)).toEqual({ status: 'canceled' })
    expect(printed).toContain(`${project}:all`)
  })

  it('edits a project and moves a diagram between projects', async () => {
    const a = await api.vault.create('project')
    const b = await api.vault.create('project')
    await api.project.update(a, { name: 'Alpha', description: 'first' })
    expect(await api.project.read(a)).toMatchObject({ name: 'Alpha', description: 'first' })
    const diagram = await api.vault.create('diagram', a)
    await api.vault.move(diagram, b)
    const tree = await api.vault.getTree()
    expect(tree.projects.find((p) => p.id === b)!.diagrams.map((d) => d.id)).toEqual([diagram])
  })
})

describe('search and bookmarks', () => {
  it('finds words in a title and in the text, and lists everything for an empty query', async () => {
    const a = await api.vault.create('note')
    await api.note.save(a, 'The quick brown fox', 'Animals')
    const b = await api.vault.create('note')
    await api.note.save(b, 'nothing here', 'Other')

    expect((await api.vault.search('fox')).notes.map((n) => n.id)).toEqual([a])
    expect((await api.vault.search('animals')).notes[0].snippet).toBeNull()
    expect((await api.vault.search('')).notes).toHaveLength(2)
    await expect(api.vault.search('x'.repeat(201))).rejects.toThrow(/Invalid search query/)
  })

  it('keeps bookmarks in order and drops unknown ids', async () => {
    const a = await api.vault.create('note')
    const b = await api.vault.create('note')
    expect(await api.bookmarks.set([b, a, 'ghost'])).toEqual([b, a])
    expect(await api.bookmarks.list()).toEqual([b, a])
  })
})

describe('export', () => {
  it('downloads a note without images as a .md file and leaves no scratch files', async () => {
    const id = await api.vault.create('note')
    await api.note.save(id, 'Some **text**', 'My note')
    expect(await api.note.export(id, 'md')).toEqual({ status: 'saved', fileName: 'My note.md' })
    expect(downloads).toHaveLength(1)
    expect(downloads[0]).toMatchObject({ fileName: 'My note.md', mime: 'text/markdown' })
    expect(downloads[0].data).toContain('# My note')
    expect(await sandbox.fs.readdir('/export-tmp')).toEqual([])
  })

  it('downloads a note with images as a zip with the images beside it', async () => {
    const id = await api.vault.create('note')
    const image = await api.note.addImage(id, new Uint8Array([7, 7, 7]), 'a.png')
    await api.note.save(id, `![pic](${image})`, 'Pics')
    expect(await api.note.export(id, 'md')).toEqual({ status: 'saved', fileName: 'Pics.zip' })
    const files = unzipSync(downloads[0].data as Uint8Array)
    expect(Object.keys(files).sort()).toEqual([
      `Pics.assets/${image.slice('files/'.length)}`,
      'Pics.md'
    ])
  })

  it('opens the print dialog for a PDF, and does not offer the zip of PDFs', async () => {
    const id = await api.vault.create('note')
    expect(await api.note.export(id, 'pdf')).toEqual({ status: 'canceled' })
    expect(printed).toEqual([id])
    await expect(api.note.export(id, 'pdf-zip')).rejects.toThrow(/not available/)
    await expect(api.note.export('ghost', 'md')).rejects.toThrow(/Unknown note/)
  })

  it('downloads a diagram as .excalidraw or PNG', async () => {
    const id = await api.vault.create('diagram')
    await api.diagram.save(id, SCENE, 'Flow')
    expect(await api.diagram.export(id, 'excalidraw')).toEqual({
      status: 'saved',
      fileName: 'Flow.excalidraw'
    })
    expect(JSON.parse(downloads[0].data as string).type).toBe('excalidraw')
    await expect(api.diagram.export(id, 'png')).rejects.toThrow(/Invalid image/)
    expect(await api.diagram.export(id, 'png', new Uint8Array([1]))).toMatchObject({
      fileName: 'Flow.png'
    })
  })
})

describe('storage', () => {
  it('opens the same vault again from the backend', async () => {
    const id = await api.vault.create('note')
    await api.note.save(id, 'kept', 'Persisted')
    const again = await createSandbox({ backend, hooks: hooks() })
    expect((await again.api.note.read(id)).markdown).toBe('kept')
    expect((await again.api.vault.getTree()).notes.map((n) => n.title)).toEqual(['Persisted'])
  })

  it('seeds an empty storage once, and never an existing vault', async () => {
    const empty = createMemoryBackend()
    let seeded = 0
    const seed = async (fs: Sandbox['fs']): Promise<void> => {
      seeded++
      await fs.mkdir('/vault/notes/seed-1', { recursive: true })
      await fs.writeFile(
        '/vault/notes/seed-1/main.md',
        '---\nid: seed-1\ntitle: Welcome\nlastUpdatedAt: 2026-12-01T00:00:00.000Z\n---\n\nHi\n'
      )
    }
    const first = await createSandbox({ backend: empty, hooks: hooks(), seed })
    expect((await first.api.vault.getTree()).notes.map((n) => n.title)).toEqual(['Welcome'])
    await createSandbox({ backend: empty, hooks: hooks(), seed })
    expect(seeded).toBe(1)
  })

  it('reset deletes everything in storage', async () => {
    await api.vault.create('note')
    await sandbox.reset()
    expect(await backend.load()).toEqual([])
  })
})
