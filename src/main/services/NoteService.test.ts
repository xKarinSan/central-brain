import { mkdtemp, readFile, rm } from 'fs/promises'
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
