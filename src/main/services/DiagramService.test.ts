import { mkdtemp, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DiagramService, isExcalidrawScene } from './DiagramService'
import { VaultService } from './VaultService'

let root: string
let vault: VaultService
let diagrams: DiagramService

const scene = (n = 0): string =>
  JSON.stringify({ type: 'excalidraw', version: 2, source: 't', elements: new Array(n), files: {} })

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cb-diagram-'))
  vault = new VaultService(root)
  await vault.init()
  diagrams = new DiagramService(vault)
})
afterEach(() => rm(root, { recursive: true, force: true }))

describe('isExcalidrawScene', () => {
  it('accepts a scene and rejects everything else', () => {
    expect(isExcalidrawScene(scene())).toBe(true)
    expect(isExcalidrawScene('not json')).toBe(false)
    expect(isExcalidrawScene('{"type":"other","elements":[]}')).toBe(false)
    expect(isExcalidrawScene('{"type":"excalidraw"}')).toBe(false)
  })
})

describe('DiagramService', () => {
  it('reads a new diagram', async () => {
    const id = await vault.createItem('diagram')
    const content = await diagrams.read(id)
    expect(content).toMatchObject({ id, name: 'untitled', deleted: false })
    expect(isExcalidrawScene(content.json)).toBe(true)
  })

  it('saves the scene and bumps lastModified in the index and metadata', async () => {
    const id = await vault.createItem('diagram')
    const before = vault.getIndex()[id].lastUpdatedAt
    await new Promise((r) => setTimeout(r, 5))
    const stamp = await diagrams.save(id, scene(2))
    expect((await diagrams.read(id)).json).toBe(scene(2))
    expect(vault.getIndex()[id].lastUpdatedAt).toBe(stamp)
    expect(stamp).not.toBe(before)
    expect(JSON.parse(await readFile(vault.diagramMetaPath(id), 'utf8')).lastModified).toBe(stamp)
  })

  it('renames through save and keeps the name on a rescan', async () => {
    const id = await vault.createItem('diagram')
    await diagrams.save(id, scene(), 'System overview')
    expect(vault.getIndex()[id].title).toBe('System overview')
    expect((await vault.scan())[id].title).toBe('System overview')
    expect(vault.diagramDir(id)).toContain(id)
  })

  it('keeps the name when none is given', async () => {
    const id = await vault.createItem('diagram')
    await diagrams.save(id, scene(), 'Keep me')
    await diagrams.save(id, scene(1))
    expect((await diagrams.read(id)).name).toBe('Keep me')
  })

  it('refuses text that is not a scene and leaves the file alone', async () => {
    const id = await vault.createItem('diagram')
    await expect(diagrams.save(id, '{"nope":1}')).rejects.toThrow()
    expect(isExcalidrawScene((await diagrams.read(id)).json)).toBe(true)
  })

  it('stores, returns and clears the thumbnail', async () => {
    const id = await vault.createItem('diagram')
    expect(await diagrams.thumbnail(id)).toBeNull()
    await diagrams.save(id, scene(), undefined, '<svg/>')
    expect(await diagrams.thumbnail(id)).toBe('<svg/>')
    await diagrams.save(id, scene(), undefined, null)
    expect(await diagrams.thumbnail(id)).toBeNull()
  })

  it('rejects unknown ids and notes', async () => {
    const note = await vault.createItem('note')
    await expect(diagrams.read('nope')).rejects.toThrow()
    await expect(diagrams.read(note)).rejects.toThrow()
  })

  it('imports a scene as a new diagram named after the file', async () => {
    const json = JSON.stringify({
      type: 'excalidraw',
      version: 2,
      source: 'https://excalidraw.com',
      elements: [{ id: 'a', type: 'rectangle' }],
      appState: {},
      files: {}
    })
    const id = await diagrams.importScene(json, 'Roadmap.excalidraw')
    const content = await diagrams.read(id)
    expect(content).toMatchObject({ id, name: 'Roadmap', deleted: false })
    expect(content.json).toBe(json)
    expect(vault.getIndex()[id]).toMatchObject({ type: 'diagram', title: 'Roadmap' })
    const second = await diagrams.importScene(json, 'Roadmap.excalidraw')
    expect(second).not.toBe(id)
  })

  it('does not import anything that is not a scene', async () => {
    const before = Object.keys(vault.getIndex()).length
    await expect(diagrams.importScene('{"type":"x"}', 'a.excalidraw')).rejects.toThrow()
    await expect(diagrams.importScene('nope', 'a.json')).rejects.toThrow()
    expect(Object.keys(vault.getIndex()).length).toBe(before)
  })
})
