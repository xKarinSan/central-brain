import { describe, expect, it } from 'vitest'
import { createSandbox, type Sandbox } from './api'
import { createMemoryBackend } from './idb'
import { seedVault } from './seed'

/** The demo vault must open through the real services exactly as a vault made by the app would. */

const hooks = {
  download: () => {},
  printNote: async () => {},
  printProject: async () => {},
  info: { name: 'Central Brain', version: 'test', platform: 'linux' as const }
}

async function opened(): Promise<Sandbox> {
  return createSandbox({ backend: createMemoryBackend(), hooks, seed: seedVault })
}

describe('the demo vault', () => {
  it('shows a welcome note with a child page, and a project holding a diagram', async () => {
    const { api } = await opened()
    const tree = await api.vault.getTree()
    expect(tree.notes.map((n) => n.title)).toEqual(['Welcome to Central Brain'])
    expect(tree.notes[0].children.map((n) => n.title)).toEqual(['How your notes are stored'])
    expect(tree.projects.map((p) => p.title)).toEqual(['Getting started'])
    expect(tree.projects[0].diagrams.map((d) => d.title)).toEqual(['Welcome flow'])
    expect(tree.projects[0].children.map((p) => p.title)).toEqual(['Sketches'])
    expect(tree.projects[0].children[0].diagrams.map((d) => d.title).sort()).toEqual([
      'Note lifecycle',
      'Request path'
    ])
    expect(tree.archivedCount).toBe(0)
  })

  it('has the welcome note bookmarked and its thread of comments', async () => {
    const { api } = await opened()
    const [welcome] = (await api.vault.getTree()).notes
    expect(await api.bookmarks.list()).toEqual([welcome.id])
    const { threads } = await api.note.readComments(welcome.id)
    expect(threads).toHaveLength(1)
    const note = await api.note.read(welcome.id)
    expect(note.markdown).toContain(threads[0].anchor.quote) // the comment finds its text
  })

  it('links a child page and an image that both exist', async () => {
    const { api, fs, imagePath } = await opened()
    const [welcome] = (await api.vault.getTree()).notes
    const { markdown } = await api.note.read(welcome.id)
    expect(markdown).toContain(`(./${welcome.children[0].id}/main.md)`)
    const name = /!\[[^\]]*\]\(files\/([^)]+)\)/.exec(markdown)![1]
    const path = imagePath(welcome.id, name)!
    expect(fs.readBytesSync(path)!.byteLength).toBeGreaterThan(100)
  })

  it('has a valid Excalidraw scene with arrows bound to pivots, and a thumbnail', async () => {
    const { api } = await opened()
    const [diagram] = (await api.vault.getTree()).diagrams.filter((d) => d.title === 'Welcome flow')
    const scene = JSON.parse((await api.diagram.read(diagram.id)).json)
    expect(scene.type).toBe('excalidraw')
    const arrows = scene.elements.filter((e: { type: string }) => e.type === 'arrow')
    expect(arrows).toHaveLength(2)
    for (const arrow of arrows) {
      expect(arrow.startBinding.fixedPoint).toBeDefined()
      expect(arrow.endBinding.fixedPoint).toBeDefined()
    }
    expect(
      scene.elements.some((e: { backgroundColor: string }) => e.backgroundColor === '#fff3a3')
    ).toBe(true)
    expect(await api.diagram.thumbnail(diagram.id)).toContain('<svg')
  })

  it('plans a project PDF with one page per diagram, sub-project last', async () => {
    const { api } = await opened()
    const [project] = (await api.vault.getTree()).projects
    const pages = await api.project.pdfPlan(project.id, true)
    expect(pages.map((p) => p.diagramName)).toEqual([
      'Welcome flow',
      'Note lifecycle',
      'Request path'
    ])
    expect(pages[1].projectPath).toEqual(['Getting started', 'Sketches'])
    expect(await api.project.pdfPlan(project.id, false)).toHaveLength(1)
  })

  it('shows a code block and a three-level list in the welcome note', async () => {
    const { api } = await opened()
    const [welcome] = (await api.vault.getTree()).notes
    const { markdown } = await api.note.read(welcome.id)
    expect(markdown).toContain('```ts')
    expect(markdown).toContain('    - Quick thoughts')
  })

  it('is found by search, in the notes and in the diagram words', async () => {
    const { api } = await opened()
    // the child page matches too, because its location (the parent's title) is searched (D39)
    const titles = (await api.vault.search('welcome')).notes.map((n) => n.title)
    expect(titles).toContain('Welcome to Central Brain')
    expect((await api.vault.search('hand-drawn')).notes).toHaveLength(0)
    expect((await api.vault.search('pivots')).diagrams.length).toBeGreaterThan(0)
  })

  it('lists the sample items as just made, so Home shows them', async () => {
    const { api } = await opened()
    const home = await api.vault.getHome()
    expect(home.recentNotes.length).toBeGreaterThan(0)
    expect(home.recentDiagrams.length).toBeGreaterThan(0)
    const age = Date.now() - Date.parse(home.recentNotes[0].lastUpdatedAt)
    expect(age).toBeLessThan(60_000)
  })
})
