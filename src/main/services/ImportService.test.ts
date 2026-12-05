import { mkdtemp, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MAX_IMPORT_FILES, type DiagramImportTree } from '../../shared/api'
import { DiagramService } from './DiagramService'
import { ImportService } from './ImportService'
import { VaultService } from './VaultService'

let root: string
let vault: VaultService
let importer: ImportService

const scene = (): string =>
  JSON.stringify({ type: 'excalidraw', version: 2, source: 't', elements: [], files: {} })
const file = (name: string): { name: string; json: string } => ({ name, json: scene() })
const empty: DiagramImportTree = { files: [], folders: [] }

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cb-import-'))
  vault = new VaultService(root)
  await vault.init()
  importer = new ImportService(vault, new DiagramService(vault))
})
afterEach(() => rm(root, { recursive: true, force: true }))

const index = (): ReturnType<VaultService['getIndex']> => vault.getIndex()
const projects = (): { id: string; title: string; parent: string | null }[] =>
  Object.entries(index())
    .filter(([, i]) => i.type === 'project')
    .map(([id, i]) => ({ id, title: i.title, parent: i.parent }))
const diagrams = (): { id: string; title: string; parent: string | null }[] =>
  Object.entries(index())
    .filter(([, i]) => i.type === 'diagram')
    .map(([id, i]) => ({ id, title: i.title, parent: i.parent }))

describe('ImportService', () => {
  it('gives each loose file a project of its own, and opens a single one', async () => {
    const one = await importer.importMany({ ...empty, files: [file('Plan.excalidraw')] })
    expect(one.imported).toBe(1)
    expect(one.open).toMatchObject({ kind: 'diagram' })
    const two = await importer.importMany({
      ...empty,
      files: [file('A.excalidraw'), file('B.excalidraw')]
    })
    expect(two.imported).toBe(2)
    expect(two.open).toBeNull()
    expect(diagrams()).toHaveLength(3)
    expect(new Set(diagrams().map((d) => d.parent)).size).toBe(3) // one project each
  })

  it('makes a project of a folder, keeps the file names and an empty description', async () => {
    const result = await importer.importMany({
      files: [],
      folders: [
        { name: 'Designs', files: [file('Login.excalidraw'), file('Home.excalidraw')], folders: [] }
      ]
    })
    expect(result).toMatchObject({ imported: 2, failed: [], open: { kind: 'project' } })
    const [project] = projects()
    expect(project.title).toBe('Designs')
    expect(
      diagrams()
        .map((d) => d.title)
        .sort()
    ).toEqual(['Home', 'Login'])
    expect(diagrams().every((d) => d.parent === project.id)).toBe(true)
    const meta = JSON.parse(await readFile(vault.projectMetaPath(project.id), 'utf8'))
    expect(meta.description).toBe('')
  })

  it('turns sub-folders into child projects', async () => {
    await importer.importMany({
      files: [],
      folders: [
        {
          name: 'Top',
          files: [file('a.excalidraw')],
          folders: [
            {
              name: 'Mid',
              files: [],
              folders: [{ name: 'Deep', files: [file('b.excalidraw')], folders: [] }]
            }
          ]
        }
      ]
    })
    const byName = Object.fromEntries(projects().map((p) => [p.title, p]))
    expect(byName.Top.parent).toBeNull()
    expect(byName.Mid.parent).toBe(byName.Top.id)
    expect(byName.Deep.parent).toBe(byName.Mid.id)
    expect(diagrams().find((d) => d.title === 'b')?.parent).toBe(byName.Deep.id)
  })

  it('names two folders with the same name apart, and avoids an existing project', async () => {
    const folder = (): DiagramImportTree['folders'][number] => ({
      name: 'Plans',
      files: [file('x.excalidraw')],
      folders: []
    })
    await importer.importMany({ files: [], folders: [folder(), folder()] })
    await importer.importMany({ files: [], folders: [folder()] })
    expect(
      projects()
        .map((p) => p.title)
        .sort()
    ).toEqual(['Plans', 'Plans (2)', 'Plans (3)'])
  })

  it('skips a bad file, lists it and still imports the rest', async () => {
    const result = await importer.importMany({
      files: [],
      folders: [
        {
          name: 'Mixed',
          files: [
            file('good.excalidraw'),
            { name: 'bad.excalidraw', json: 'not json' },
            { name: 'notes.txt', json: 'hello' }
          ],
          folders: []
        }
      ]
    })
    expect(result.imported).toBe(1)
    expect(result.failed.map((f) => f.name).sort()).toEqual(['bad.excalidraw', 'notes.txt'])
    expect(diagrams()).toHaveLength(1)
  })

  it('leaves no empty project for a folder with nothing to import', async () => {
    const result = await importer.importMany({
      files: [],
      folders: [
        { name: 'Empty', files: [], folders: [] },
        {
          name: 'OnlyBad',
          files: [{ name: 'x.excalidraw', json: '{' }],
          folders: [{ name: 'Inner', files: [], folders: [] }]
        }
      ]
    })
    expect(result.imported).toBe(0)
    expect(result.open).toBeNull()
    expect(result.failed).toHaveLength(1)
    expect(projects()).toHaveLength(0)
  })

  it('does not create a parent project for a folder whose only content is in a sub-folder', async () => {
    await importer.importMany({
      files: [],
      folders: [
        {
          name: 'Outer',
          files: [],
          folders: [{ name: 'Inner', files: [file('a.excalidraw')], folders: [] }]
        }
      ]
    })
    expect(
      projects()
        .map((p) => p.title)
        .sort()
    ).toEqual(['Inner', 'Outer'])
  })

  it('refuses more files than the limit and writes nothing', async () => {
    const files = Array.from({ length: MAX_IMPORT_FILES + 1 }, (_, i) => file(`f${i}.excalidraw`))
    await expect(importer.importMany({ files, folders: [] })).rejects.toThrow(/Too many/)
    expect(diagrams()).toHaveLength(0)
  })

  it('refuses input that is not a tree', async () => {
    await expect(importer.importMany(null as unknown as DiagramImportTree)).rejects.toThrow()
  })
})
