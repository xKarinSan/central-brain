import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DiagramService } from './DiagramService'
import { NoteService } from './NoteService'
import { ProjectService } from './ProjectService'
import { diagramText, noteText, queryTerms, SearchService, snippetOf } from './SearchService'
import { TrashService } from './TrashService'
import { VaultService } from './VaultService'

let root: string
let vault: VaultService
let notes: NoteService
let diagrams: DiagramService
let projects: ProjectService
let search: SearchService

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cb-search-'))
  vault = new VaultService(root)
  await vault.init()
  notes = new NoteService(vault)
  diagrams = new DiagramService(vault)
  projects = new ProjectService(vault)
  search = new SearchService(vault)
})
afterEach(() => rm(root, { recursive: true, force: true }))

const scene = (...texts: string[]): string =>
  JSON.stringify({
    type: 'excalidraw',
    version: 2,
    elements: texts.map((text, i) => ({ id: `t${i}`, type: 'text', text, originalText: text })),
    appState: {},
    files: {}
  })

/** Sets an item's last modified time, so tests control the order. */
const touch = (id: string, iso: string): void => {
  vault.getIndex()[id].lastUpdatedAt = iso
}

async function note(title: string, markdown = '', parent?: string): Promise<string> {
  const id = await vault.createItem('note', parent)
  await notes.save(id, markdown, title)
  return id
}

async function diagram(name: string, ...texts: string[]): Promise<string> {
  const id = await vault.createItem('diagram')
  await diagrams.save(id, scene(...texts), name)
  return id
}

const ids = (hits: { id: string }[]): string[] => hits.map((h) => h.id)

describe('SearchService', () => {
  it('finds notes by title, ignoring case and word order', async () => {
    const a = await note('Electron architecture')
    await note('Reading list')
    const result = await search.search('ARCHITECTURE electron')
    expect(ids(result.notes)).toEqual([a])
    expect(result.notes[0]).toMatchObject({
      type: 'note',
      title: 'Electron architecture',
      snippet: null
    })
    expect(result.diagrams).toEqual([])
  })

  it('finds notes by their text and shows where it matched', async () => {
    const a = await note('Decisions', 'We picked **TipTap** because it is headless.')
    const result = await search.search('headless')
    expect(ids(result.notes)).toEqual([a])
    expect(result.notes[0].snippet).toBe('We picked TipTap because it is headless.')
  })

  it('needs every word, which may come from the title, the path and the text', async () => {
    const parent = await note('Project Atlas')
    const child = await note('Data model', 'Tables for notes and diagrams.', parent)
    await note('Other', 'Tables only.')
    expect(ids((await search.search('atlas tables')).notes)).toEqual([child])
    expect((await search.search('atlas tables')).notes[0].path).toEqual(['Project Atlas'])
    expect((await search.search('atlas missingword')).notes).toEqual([])
  })

  it('puts diagrams and projects in the second group, matched by name, project and drawn text', async () => {
    const d = await diagram('Login flow', 'Sign in', 'Two-factor code')
    const projectId = vault.getIndex()[d].parent!
    await projects.update(projectId, { name: 'Auth', description: 'Everything about signing in' })

    const byText = await search.search('two-factor')
    expect(ids(byText.diagrams)).toEqual([d])
    expect(byText.diagrams[0]).toMatchObject({ type: 'diagram', path: ['Auth'] })
    expect(byText.diagrams[0].snippet).toContain('Two-factor code')

    // The project name matches the project itself and the diagrams inside it.
    const byProject = await search.search('auth')
    expect(byProject.diagrams.map((h) => h.type).sort()).toEqual(['diagram', 'project'])
    expect(byProject.notes).toEqual([])

    // A project's description is searched too.
    expect(ids((await search.search('signing')).diagrams)).toEqual([projectId])
  })

  it('sorts each group by last modified, newest first', async () => {
    const older = await note('Plan one')
    const newer = await note('Plan two')
    const middle = await note('Plan three')
    touch(older, '2026-01-01T00:00:00.000Z')
    touch(newer, '2026-03-01T00:00:00.000Z')
    touch(middle, '2026-02-01T00:00:00.000Z')
    expect(ids((await search.search('plan')).notes)).toEqual([newer, middle, older])
  })

  it('lists everything for an empty query, and leaves out trashed items', async () => {
    const kept = await note('Kept')
    const gone = await note('Gone')
    const d = await diagram('Sketch')
    await new TrashService(vault).trash(gone)
    const all = await search.search('   ')
    expect(ids(all.notes)).toEqual([kept])
    expect(ids(all.diagrams)).toContain(d)
    expect(ids((await search.search('gone')).notes)).toEqual([])
  })

  it('sees a note edited after an earlier search', async () => {
    const a = await note('Draft', 'first words')
    expect(ids((await search.search('later')).notes)).toEqual([])
    await notes.save(a, 'later words')
    expect(ids((await search.search('later')).notes)).toEqual([a])
  })

  it('caps each group', async () => {
    for (let i = 0; i < 4; i++) await note(`Item ${i}`)
    expect((await search.search('item', 3)).notes).toHaveLength(3)
  })
})

describe('text extraction', () => {
  it('takes Markdown syntax out of a note but keeps the words', () => {
    const md = [
      '---',
      'title: "T"',
      '---',
      '# Heading',
      '- [Electron docs](https://electronjs.org) and ![diagram](files/a.png)',
      '<details>',
      '<summary>Why?</summary>',
      '',
      '> quoted *text*',
      '</details>',
      '[TOC]',
      '| A | B |',
      '| --- | --- |',
      '```ts',
      'const x = 1',
      '```'
    ].join('\n')
    expect(noteText(md)).toBe('Heading Electron docs and diagram Why? quoted text A B const x = 1')
  })

  it('reads the words drawn in a diagram, skipping deleted ones and broken files', () => {
    const json = JSON.stringify({
      elements: [
        { type: 'text', text: 'wrapped\nline', originalText: 'wrapped line' },
        { type: 'text', text: 'deleted', isDeleted: true },
        { type: 'rectangle' }
      ]
    })
    expect(diagramText(json)).toBe('wrapped line')
    expect(diagramText('not json')).toBe('')
  })

  it('splits queries into lower-case words', () => {
    expect(queryTerms('  Foo   BAR ')).toEqual(['foo', 'bar'])
    expect(queryTerms('')).toEqual([])
  })

  it('cuts a snippet around the match at word boundaries', () => {
    const text = `${'word '.repeat(30)}needle ${'more '.repeat(40)}`.trim()
    const s = snippetOf(text, ['needle'])!
    expect(s.startsWith('…word')).toBe(true)
    expect(s.endsWith('…')).toBe(true)
    expect(s).toContain('needle')
    expect(snippetOf('abc', ['zzz'])).toBeNull()
  })
})
