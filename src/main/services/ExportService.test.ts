import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ExportService } from './ExportService'
import { NoteService } from './NoteService'
import { TrashService } from './TrashService'
import { VaultService } from './VaultService'

let root: string
let out: string
let vault: VaultService
let notes: NoteService
let exporter: ExportService
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cb-export-vault-'))
  out = await mkdtemp(join(tmpdir(), 'cb-export-out-'))
  vault = new VaultService(root)
  await vault.init()
  notes = new NoteService(vault)
  exporter = new ExportService(vault, notes)
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
  await rm(out, { recursive: true, force: true })
})

describe('exportMarkdown', () => {
  it('writes the note with its title and copies its images next to it', async () => {
    const id = await vault.createItem('note')
    const rel = await notes.addImage(id, PNG, 'shot.png')
    await notes.save(id, `Intro.\n\n![Shot](${rel})\n`, 'My Plan')

    const result = await exporter.exportMarkdown(id, join(out, 'My Plan.md'))
    expect(result).toEqual({ fileName: 'My Plan.md', imageCount: 1 })

    const text = await readFile(join(out, 'My Plan.md'), 'utf8')
    const name = rel.replace('files/', '')
    expect(text).toBe(`# My Plan\n\nIntro.\n\n![Shot](My%20Plan.assets/${name})\n`)
    expect(new Uint8Array(await readFile(join(out, 'My Plan.assets', name)))).toEqual(PNG)
  })

  it('copies the picture of a diagram and survives one that is gone', async () => {
    const id = await vault.createItem('note')
    const diagram = await vault.createItem('diagram')
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"/>'
    await writeFile(join(vault.diagramDir(diagram), 'thumbnail.svg'), svg)
    const gone = '0b2f3c1e-9a4d-4c6e-8f10-2d5b7a9c1e34'
    await notes.save(id, `[Flow](diagram:${diagram})\n\n[Old](diagram:${gone})\n`, 'Doc')
    const result = await exporter.exportMarkdown(id, join(out, 'Doc.md'))
    expect(result.imageCount).toBe(1)
    const text = await readFile(join(out, 'Doc.md'), 'utf8')
    expect(text).toContain(`![untitled](Doc.assets/diagram-${diagram}.svg)`)
    expect(text).toContain('_Diagram not available_')
    expect(await readFile(join(out, 'Doc.assets', `diagram-${diagram}.svg`), 'utf8')).toBe(svg)
  })

  it('creates no assets folder for a note without images', async () => {
    const id = await vault.createItem('note')
    await notes.save(id, 'Just text.\n', 'Plain')
    await exporter.exportMarkdown(id, join(out, 'Plain.md'))
    expect(await readdir(out)).toEqual(['Plain.md'])
  })

  it('adds .md when the chosen name has no extension, and keeps the original untouched', async () => {
    const id = await vault.createItem('note')
    await notes.save(id, 'Body.\n', 'T')
    const before = await readFile(vault.notePath(id), 'utf8')
    expect((await exporter.exportMarkdown(id, join(out, 'chosen'))).fileName).toBe('chosen.md')
    expect(await readFile(vault.notePath(id), 'utf8')).toBe(before)
  })

  it('turns child pages into a list of live titles and skips trashed ones', async () => {
    const parent = await vault.createItem('note')
    const kept = await vault.createItem('note', parent)
    const trashed = await vault.createItem('note', parent)
    await notes.save(kept, '', 'Kept page')
    await notes.save(trashed, '', 'Trashed page')
    const row = (id: string, t: string): string => `[${t}](./${id}/main.md)`
    await notes.save(
      parent,
      `Sub-pages\n\n${row(kept, 'Kept page')}\n\n${row(trashed, 'Trashed page')}\n`,
      'Parent'
    )
    await new TrashService(vault).trash(trashed)

    await exporter.exportMarkdown(parent, join(out, 'Parent.md'))
    expect(await readFile(join(out, 'Parent.md'), 'utf8')).toBe(
      '# Parent\n\nSub-pages\n\n- Kept page\n'
    )
  })

  it('exports a child page using its own images', async () => {
    const parent = await vault.createItem('note')
    const child = await vault.createItem('note', parent)
    const rel = await notes.addImage(child, PNG, 'c.png')
    await notes.save(child, `![](${rel})\n`, 'Child')
    await exporter.exportMarkdown(child, join(out, 'Child.md'))
    expect(await readdir(join(out, 'Child.assets'))).toEqual([rel.replace('files/', '')])
  })

  it('leaves the link as written when an image file is missing, and does not fail', async () => {
    const id = await vault.createItem('note')
    await notes.save(id, '![Lost](files/missing.png)\n', 'Lost')
    expect((await exporter.exportMarkdown(id, join(out, 'Lost.md'))).imageCount).toBe(0)
    expect(await readFile(join(out, 'Lost.md'), 'utf8')).toContain(
      '![Lost](Lost.assets/missing.png)'
    )
  })

  it('can export over an earlier export', async () => {
    const id = await vault.createItem('note')
    await notes.save(id, 'One.\n', 'Twice')
    await exporter.exportMarkdown(id, join(out, 'Twice.md'))
    await notes.save(id, 'Two.\n')
    await exporter.exportMarkdown(id, join(out, 'Twice.md'))
    expect(await readFile(join(out, 'Twice.md'), 'utf8')).toBe('# Twice\n\nTwo.\n')
  })

  it('refuses a relative path and an unknown note', async () => {
    const id = await vault.createItem('note')
    await expect(exporter.exportMarkdown(id, 'relative/out.md')).rejects.toThrow('absolute')
    await expect(exporter.exportMarkdown('nope', join(out, 'x.md'))).rejects.toThrow()
  })

  it('writes into a folder that has other files without touching them', async () => {
    await mkdir(join(out, 'sub'))
    const id = await vault.createItem('note')
    await notes.save(id, 'x\n', 'T')
    await exporter.exportMarkdown(id, join(out, 'sub', 'T.md'))
    expect((await readdir(join(out, 'sub'))).sort()).toEqual(['T.md'])
  })
})

describe('defaultName', () => {
  it('is the title made safe for a file name', async () => {
    const id = await vault.createItem('note')
    await notes.save(id, '', 'Plan: v2?')
    expect(exporter.defaultName(id)).toBe('Plan v2')
    expect(exporter.defaultName('nope')).toBe('Untitled')
  })
})
