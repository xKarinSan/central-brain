import { access, mkdtemp, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { NoteService } from './NoteService'
import { VaultService } from './VaultService'

let root: string
let vault: VaultService
let notes: NoteService

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cb-note-'))
  vault = new VaultService(root)
  await vault.init()
  notes = new NoteService(vault)
})
afterEach(() => rm(root, { recursive: true, force: true }))

describe('NoteService', () => {
  it('reads an empty new note', async () => {
    const id = await vault.createItem('note')
    expect(await notes.read(id)).toMatchObject({
      id,
      title: 'untitled',
      markdown: '',
      deleted: false
    })
  })

  it('saves the body and bumps lastUpdatedAt', async () => {
    const id = await vault.createItem('note')
    const before = vault.getIndex()[id].lastUpdatedAt
    await new Promise((r) => setTimeout(r, 5))
    await notes.save(id, '# Hi\n')
    expect((await notes.read(id)).markdown).toBe('# Hi\n')
    expect(vault.getIndex()[id].lastUpdatedAt).not.toBe(before)
  })

  it('renames through save and keeps the new title on a rescan', async () => {
    const id = await vault.createItem('note')
    await notes.save(id, 'body', 'Architecture: v2')
    expect(vault.getIndex()[id].title).toBe('Architecture: v2')
    expect((await vault.scan())[id].title).toBe('Architecture: v2')
    expect(await readFile(vault.notePath(id), 'utf8')).toContain('body')
  })

  it('keeps the stored title when none is given', async () => {
    const id = await vault.createItem('note')
    await notes.save(id, 'x')
    expect(vault.getIndex()[id].title).toBe('untitled')
  })

  it('rejects unknown ids', async () => {
    await expect(notes.read('nope')).rejects.toThrow()
    await expect(notes.save('nope', '')).rejects.toThrow()
  })
})

describe('images', () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])

  it('stores an image beside main.md and returns a relative path', async () => {
    const id = await vault.createItem('note')
    const rel = await notes.addImage(id, png, 'Screen Shot.PNG')
    expect(rel).toMatch(/^files\/[0-9a-f-]{36}\.png$/)
    expect(new Uint8Array(await readFile(join(vault.noteDir(id), rel)))).toEqual(png)
  })

  it('keeps the image in the note folder of a child page', async () => {
    const parent = await vault.createItem('note')
    const child = await vault.createItem('note', parent)
    const rel = await notes.addImage(child, png, 'a.webp')
    await access(join(vault.noteDir(child), rel))
    expect(vault.noteDir(child)).toContain(parent)
  })

  it('accepts png, jpg, jpeg, gif, webp and svg and normalizes jpeg to jpg', async () => {
    const id = await vault.createItem('note')
    for (const name of ['a.png', 'a.jpg', 'a.gif', 'a.webp', 'a.svg'])
      expect(await notes.addImage(id, png, name)).toMatch(new RegExp(`[.]${name.slice(2)}$`))
    expect(await notes.addImage(id, png, 'a.jpeg')).toMatch(/\.jpg$/)
  })

  it('rejects other types, empty files and unknown notes', async () => {
    const id = await vault.createItem('note')
    await expect(notes.addImage(id, png, 'x.exe')).rejects.toThrow('Unsupported')
    await expect(notes.addImage(id, png, 'noext')).rejects.toThrow()
    await expect(notes.addImage(id, new Uint8Array(), 'x.png')).rejects.toThrow('empty')
    await expect(notes.addImage('nope', png, 'x.png')).rejects.toThrow()
  })

  it('only resolves plain image names inside files/', async () => {
    const id = await vault.createItem('note')
    expect(notes.imagePath(id, 'a.png')).toBe(join(vault.noteDir(id), 'files', 'a.png'))
    for (const bad of [
      '../main.md',
      '..\\main.md',
      'a/b.png',
      '.hidden.png',
      'main.md',
      'a.txt',
      ''
    ])
      expect(notes.imagePath(id, bad)).toBeNull()
    expect(notes.imagePath('nope', 'a.png')).toBeNull()
  })

  it('keeps images when the note is trashed and restored', async () => {
    const id = await vault.createItem('note')
    const rel = await notes.addImage(id, png, 'a.png')
    const { TrashService } = await import('./TrashService')
    const trash = new TrashService(vault)
    await trash.trash(id)
    await access(join(vault.noteDir(id), rel))
    await trash.restore(id)
    await access(join(vault.noteDir(id), rel))
  })
})
