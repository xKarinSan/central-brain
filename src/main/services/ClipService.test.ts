import { access, mkdtemp, readdir, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ClipService } from './ClipService'
import { NoteService } from './NoteService'
import { VaultService } from './VaultService'

let root: string
let vault: VaultService
let notes: NoteService
let clips: ClipService
const PNG = new Uint8Array([137, 80, 78, 71, 1, 2, 3])

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cb-clip-'))
  vault = new VaultService(root)
  await vault.init()
  notes = new NoteService(vault)
  clips = new ClipService(vault, notes)
})
afterEach(() => rm(root, { recursive: true, force: true }))

const clipFiles = (): Promise<string[]> =>
  readdir(join(root, '.central-brain', 'clip', 'files')).catch(() => [])

describe('ClipService', () => {
  it('has no clip at first, and a damaged file is no clip', async () => {
    expect(await clips.read()).toBeNull()
    await clips.begin()
    await clips.save({ markdown: 'x', title: 't', sourceUrl: 'https://a.test/' })
    await rm(join(root, '.central-brain', 'clip', 'clip.json'))
    expect(await clips.read()).toBeNull()
  })

  it('saves and reads the clip, trimming the title', async () => {
    const id = await clips.begin()
    const saved = await clips.save({
      markdown: 'Hello',
      title: '  A page  ',
      sourceUrl: 'https://a.test/x'
    })
    expect(saved.id).toBe(id)
    expect(await clips.read()).toMatchObject({
      id,
      title: 'A page',
      markdown: 'Hello',
      sourceUrl: 'https://a.test/x'
    })
  })

  it('begin deletes the old clip and its images', async () => {
    await clips.begin()
    await clips.addImage(PNG, 'a.png')
    await clips.save({ markdown: 'old', title: '', sourceUrl: '' })
    expect(await clipFiles()).toHaveLength(1)
    await clips.begin()
    expect(await clipFiles()).toHaveLength(0)
    expect(await clips.read()).toBeNull()
  })

  it('refuses images of the wrong type, empty ones and ones that are too large', async () => {
    await clips.begin()
    await expect(clips.addImage(PNG, 'a.exe')).rejects.toThrow(/Unsupported/)
    await expect(clips.addImage(new Uint8Array(), 'a.png')).rejects.toThrow(/empty/)
    await expect(clips.addImage(new Uint8Array(26 * 1024 * 1024), 'a.png')).rejects.toThrow(/25 MB/)
  })

  it('refuses a clip that is not text or is too large', async () => {
    await clips.begin()
    await expect(clips.save({ markdown: 3 } as never)).rejects.toThrow(/Invalid/)
    await expect(
      clips.save({ markdown: 'x'.repeat(5 * 1024 * 1024 + 1), title: '', sourceUrl: '' })
    ).rejects.toThrow(/too large/)
  })

  it('pasteInto copies the used images into the note and rewrites only their paths', async () => {
    await clips.begin()
    const path = await clips.addImage(PNG, 'pic.png')
    await clips.save({
      markdown: `![a](${path})\n\n[link](files/not-an-image.txt) ![remote](https://x.test/i.png)`,
      title: 'T',
      sourceUrl: ''
    })
    const note = await vault.createItem('note')
    const markdown = await clips.pasteInto(note)
    const copied = /!\[a\]\((files\/[^)]+)\)/.exec(markdown)?.[1]
    expect(copied).toBeDefined()
    expect(copied).not.toBe(path)
    expect(await readFile(join(vault.noteDir(note), copied as string))).toEqual(Buffer.from(PNG))
    expect(markdown).toContain('[link](files/not-an-image.txt)')
    expect(markdown).toContain('![remote](https://x.test/i.png)')
  })

  it('pasteInto turns an image whose file is gone into text', async () => {
    await clips.begin()
    await clips.save({ markdown: 'x ![cat](files/missing.png) y', title: '', sourceUrl: '' })
    const note = await vault.createItem('note')
    expect(await clips.pasteInto(note)).toBe('x Image: cat y')
  })

  it('pasteInto ignores a path that tries to leave the clip folder', async () => {
    await clips.begin()
    await clips.save({ markdown: '![x](files/..%2f..%2fclip.json)', title: '', sourceUrl: '' })
    const note = await vault.createItem('note')
    expect(await clips.pasteInto(note)).toBe('Image: x')
  })

  it('createNote writes the title, the body and the images', async () => {
    await clips.begin()
    const path = await clips.addImage(PNG, 'pic.png')
    await clips.save({ markdown: `Source\n\n![p](${path})`, title: 'Web page', sourceUrl: '' })
    const id = await clips.createNote()
    const note = await notes.read(id)
    expect(note.title).toBe('Web page')
    expect(note.markdown).toMatch(/!\[p\]\(files\/[\w-]+\.png\)/)
    expect(vault.getIndex()[id].parent).toBeNull()
    await access(join(vault.noteDir(id), 'files'))
  })

  it('createNote keeps the default title when the clip has none, and fails with no clip', async () => {
    await expect(clips.createNote()).rejects.toThrow(/nothing/)
    await clips.begin()
    await clips.save({ markdown: 'body', title: '  ', sourceUrl: '' })
    const id = await clips.createNote()
    expect((await notes.read(id)).title).toBe('untitled')
  })

  it('is not an item in the vault', async () => {
    await clips.begin()
    await clips.save({ markdown: 'x', title: 'x', sourceUrl: '' })
    expect(Object.keys((await vault.scan()) as object)).toHaveLength(0)
  })
})
