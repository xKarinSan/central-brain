import { access, constants, mkdir, readdir, readFile, rm, stat } from 'fs/promises'
import { randomUUID } from 'crypto'
import { join } from 'path'
import type {
  DiagramItem,
  ProjectNode,
  HomeData,
  IndexEntry,
  ItemType,
  NoteNode,
  VaultIndex,
  VaultTree
} from '../../shared/api'
import { atomicWrite } from './atomicWrite'
import { removeChildLink } from './childLinks'
import { parseDiagramMeta, serializeDiagramMeta } from './diagramMeta'
import { parseNote, serializeNote } from './frontmatter'
import { NamingService } from './NamingService'
import { parseProjectMeta, serializeProjectMeta } from './projectMeta'

const INDEX_DIR = '.central-brain'
const INDEX_FILE = 'index.json'
const NOTE_FILE = 'main.md'
const ASSET_DIR = 'files'
const DIAGRAM_FILE = 'main.excalidraw'
const DIAGRAM_META_FILE = 'metadata.json'
const PROJECT_DIR = 'projects'
const PROJECT_META_FILE = 'metadata.json'
const EMPTY_SCENE =
  JSON.stringify(
    {
      type: 'excalidraw',
      version: 2,
      source: 'central-brain',
      elements: [],
      appState: {},
      files: {}
    },
    null,
    2
  ) + '\n'

/** Stable text form of an index, so key order does not matter when comparing two of them. */
function canonical(index: VaultIndex): string {
  const sortKeys = (_key: string, value: unknown): unknown =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : value
  return JSON.stringify(index, sortKeys)
}

export class VaultService {
  private index: VaultIndex = {}
  private readonly naming = new NamingService()
  /** Serializes mutations so two quick creates cannot pick the same title. */
  private queue: Promise<unknown> = Promise.resolve()

  constructor(readonly root: string) {}

  /** Runs a vault mutation after all earlier ones have finished. */
  runExclusive<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.catch(() => undefined)
    return run
  }

  /** True when the folder exists and is readable and writable. */
  static async isUsable(root: string): Promise<boolean> {
    try {
      if (!(await stat(root)).isDirectory()) return false
      await access(root, constants.R_OK | constants.W_OK)
      return true
    } catch {
      return false
    }
  }

  /** Creates the folder layout, rebuilds the index from disk and saves it. */
  async init(): Promise<void> {
    await mkdir(join(this.root, 'notes'), { recursive: true })
    await mkdir(join(this.root, 'diagrams'), { recursive: true })
    await mkdir(join(this.root, PROJECT_DIR), { recursive: true })
    this.index = await this.load()
    await this.saveIndex()
  }

  getIndex(): VaultIndex {
    return this.index
  }

  // ---- index file ----

  private get indexPath(): string {
    return join(this.root, INDEX_DIR, INDEX_FILE)
  }

  async saveIndex(): Promise<void> {
    await atomicWrite(this.indexPath, JSON.stringify(this.index, null, 2))
  }

  /**
   * Re-reads the vault from disk to pick up edits made outside the app. Waits for in-flight
   * mutations, writes index.json only when something changed, and never recreates a vault folder
   * that was deleted or became unreadable.
   */
  refresh(): Promise<'changed' | 'unchanged' | 'unavailable'> {
    return this.runExclusive(async () => {
      if (!(await VaultService.isUsable(this.root))) return 'unavailable'
      const next = await this.scan() // no migration here: that happens once, when the vault opens
      if (canonical(next) === canonical(this.index)) return 'unchanged'
      this.index = next
      await this.saveIndex()
      return 'changed'
    })
  }

  // ---- create ----

  /**
   * Creates an untitled note (optionally under a live parent note) or diagram and returns its id.
   * Files are written first, then the index, so a crash leaves a folder the next scan picks up.
   */
  createItem(type: ItemType, parentId?: string | null): Promise<string> {
    return this.runExclusive(async () => {
      const given = parentId ?? null
      // Notes nest under notes; projects under projects; a diagram sits in a project.
      const parentType = type === 'note' ? 'note' : 'project'
      if (given) {
        const p = this.index[given]
        if (!p || p.type !== parentType || p.deleted)
          throw new Error(`Parent ${parentType} not found: ${given}`)
      }
      const id = randomUUID()
      const title = this.naming.nextTitle(this.index, type)
      const now = new Date().toISOString()
      let parent = given
      // A diagram made outside any project gets a project of its own, named after it.
      if (type === 'diagram' && !parent) {
        parent = randomUUID()
        const projectTitle = this.uniqueProjectTitle(title)
        await this.writeProject(parent, {
          name: projectTitle,
          description: '',
          parent: null,
          isDeleted: false,
          lastModified: now,
          deletedDate: null
        })
        this.index[parent] = {
          type: 'project',
          title: projectTitle,
          parent: null,
          deleted: false,
          lastUpdatedAt: now
        }
      }
      const entry: IndexEntry = { type, title, parent, deleted: false, lastUpdatedAt: now }

      if (type === 'note') {
        const dir = join(parent ? this.noteDir(parent) : join(this.root, 'notes'), id)
        await atomicWrite(
          join(dir, NOTE_FILE),
          serializeNote({ title, deleted: false, lastUpdatedAt: now }, '')
        )
      } else if (type === 'project') {
        await this.writeProject(id, {
          name: title,
          description: '',
          parent,
          isDeleted: false,
          lastModified: now,
          deletedDate: null
        })
      } else {
        const dir = this.diagramDir(id)
        await atomicWrite(this.diagramPath(id), EMPTY_SCENE)
        await atomicWrite(
          join(dir, DIAGRAM_META_FILE),
          serializeDiagramMeta({
            name: title,
            isDeleted: false,
            lastModified: now,
            deletedDate: null,
            projectId: parent
          })
        )
      }
      this.index[id] = entry
      await this.saveIndex()
      return id
    })
  }

  // ---- item state (used by TrashService; call inside runExclusive) ----

  /** Ids of every descendant of a note, at any depth. */
  descendantIds(id: string): string[] {
    const out: string[] = []
    const walk = (parent: string): void => {
      for (const [childId, item] of Object.entries(this.index)) {
        if (item.parent === parent) {
          out.push(childId)
          walk(childId)
        }
      }
    }
    walk(id)
    return out
  }

  /** Ids of the ancestors of an item, nearest parent first. */
  ancestorIds(id: string): string[] {
    const out: string[] = []
    for (let p = this.index[id]?.parent ?? null; p; p = this.index[p]?.parent ?? null) {
      if (out.includes(p)) break
      out.push(p)
    }
    return out
  }

  /**
   * Writes the deleted state to the item's own file (note frontmatter or diagram metadata.json)
   * and updates the in-memory index. Does not save index.json: the caller does that once.
   */
  async setDeletedState(id: string, deletedAt: string | null): Promise<void> {
    const item = this.index[id]
    if (!item) throw new Error(`Unknown item: ${id}`)
    const deleted = deletedAt !== null

    if (item.type === 'note') {
      const file = this.notePath(id)
      const { meta, body } = parseNote(await readFile(file, 'utf8'))
      await atomicWrite(
        file,
        serializeNote(
          { ...meta, title: meta.title || item.title, deleted, deletedAt: deletedAt ?? undefined },
          body
        )
      )
    } else if (item.type === 'project') {
      const file = this.projectMetaPath(id)
      let text = ''
      try {
        text = await readFile(file, 'utf8')
      } catch {
        // missing metadata.json: rebuild it from the index entry
      }
      const meta = parseProjectMeta(text, {
        name: item.title,
        description: '',
        parent: item.parent,
        isDeleted: false,
        lastModified: item.lastUpdatedAt ?? new Date().toISOString(),
        deletedDate: null
      })
      await atomicWrite(
        file,
        serializeProjectMeta({ ...meta, isDeleted: deleted, deletedDate: deletedAt })
      )
    } else {
      const file = join(this.diagramDir(id), DIAGRAM_META_FILE)
      let text = ''
      try {
        text = await readFile(file, 'utf8')
      } catch {
        // missing metadata.json: rebuild it from the index entry
      }
      const meta = parseDiagramMeta(text, {
        name: item.title,
        isDeleted: false,
        lastModified: item.lastUpdatedAt ?? new Date().toISOString(),
        deletedDate: null,
        projectId: item.parent
      })
      await atomicWrite(
        file,
        serializeDiagramMeta({ ...meta, isDeleted: deleted, deletedDate: deletedAt })
      )
    }

    item.deleted = deleted
    if (deletedAt) item.deletedAt = deletedAt
    else delete item.deletedAt
  }

  /** Removes an item and all its descendants from disk and from the index, then saves the index. */
  async removeFromDisk(id: string): Promise<void> {
    if (!this.index[id]) throw new Error(`Unknown item: ${id}`)
    const doomed = [id, ...this.descendantIds(id)]
    const parent = this.index[id].parent
    // A note's children live inside its folder, so one removal covers them. Projects and diagrams
    // each have a folder of their own.
    const dirs =
      this.index[id].type === 'note'
        ? [this.noteDir(id)]
        : doomed.map((d) =>
            this.index[d].type === 'project' ? this.projectDir(d) : this.diagramDir(d)
          )
    for (const dir of dirs) await rm(dir, { recursive: true, force: true })
    for (const doomedId of doomed) delete this.index[doomedId]
    if (parent && this.index[parent]?.type === 'note') await this.dropChildLink(parent, id)
    await this.saveIndex()
  }

  /**
   * Removes the child page line from the parent's file after the child is gone for good. This is
   * cleanup, not an edit, so lastUpdatedAt is left alone. Best effort: a missing parent file is fine.
   */
  private async dropChildLink(parentId: string, childId: string): Promise<void> {
    const file = this.notePath(parentId)
    let text: string
    try {
      text = await readFile(file, 'utf8')
    } catch {
      return
    }
    const { meta, body } = parseNote(text)
    const next = removeChildLink(body, childId)
    if (next !== body) await atomicWrite(file, serializeNote(meta, next))
  }

  // ---- scan ----

  /**
   * Rebuilds the index from the folder tree: note frontmatter and diagram metadata.json.
   * The existing index.json is never read, so a missing or corrupt one cannot matter.
   */
  async scan(): Promise<VaultIndex> {
    const next: VaultIndex = {}
    await this.scanNotes(join(this.root, 'notes'), null, next)
    await this.scanProjects(next)
    await this.scanDiagrams(next)
    this.repairParents(next)
    return next
  }

  /**
   * The index as found on disk, after giving diagrams from before projects existed a project. Only
   * `init` (the vault opening) does this, so a rescan while the app runs never writes.
   */
  private async load(): Promise<VaultIndex> {
    const next = await this.scan()
    await this.adoptOrphanDiagrams(next)
    return next
  }

  /**
   * Diagrams made before projects existed (no `projectId`, or one that points nowhere) each get a
   * project of their own, named after the diagram ("Name", then "Name (2)"...). The project is
   * written first and the diagram's metadata second, so a failure in between leaves at most an
   * empty project. A diagram that cannot be updated stays unfiled and is tried again on the next
   * open. Running it again changes nothing.
   */
  private async adoptOrphanDiagrams(index: VaultIndex): Promise<void> {
    const orphans = Object.entries(index)
      .filter(([, item]) => item.type === 'diagram' && item.parent === null)
      .sort(([ia, a], [ib, b]) => a.title.localeCompare(b.title) || (ia < ib ? -1 : 1))
    for (const [id, item] of orphans) {
      const projectId = randomUUID()
      const title = this.uniqueProjectTitle(item.title, index)
      const now = new Date().toISOString()
      try {
        await this.writeProject(projectId, {
          name: title,
          description: '',
          parent: null,
          isDeleted: false,
          lastModified: now,
          deletedDate: null
        })
      } catch {
        continue
      }
      try {
        const file = join(this.diagramDir(id), DIAGRAM_META_FILE)
        let text = ''
        try {
          text = await readFile(file, 'utf8')
        } catch {
          // missing metadata.json: rebuilt from the index entry
        }
        const meta = parseDiagramMeta(text, {
          name: item.title,
          isDeleted: item.deleted,
          lastModified: item.lastUpdatedAt ?? now,
          deletedDate: item.deletedAt ?? null
        })
        await atomicWrite(file, serializeDiagramMeta({ ...meta, projectId }))
      } catch {
        await rm(this.projectDir(projectId), { recursive: true, force: true }).catch(() => {})
        continue
      }
      index[projectId] = {
        type: 'project',
        title,
        parent: null,
        deleted: false,
        lastUpdatedAt: now
      }
      item.parent = projectId
    }
  }

  /** `base`, or `base (2)`, `base (3)`... when a live project already has that name. */
  private uniqueProjectTitle(base: string, index: VaultIndex = this.index): string {
    const taken = new Set<string>()
    for (const item of Object.values(index)) {
      if (item.type === 'project' && !item.deleted) taken.add(item.title.trim().toLowerCase())
    }
    if (!taken.has(base.trim().toLowerCase())) return base
    for (let n = 2; ; n++) {
      const candidate = `${base} (${n})`
      if (!taken.has(candidate.toLowerCase())) return candidate
    }
  }

  private writeProject(
    id: string,
    meta: Parameters<typeof serializeProjectMeta>[0]
  ): Promise<void> {
    return atomicWrite(this.projectMetaPath(id), serializeProjectMeta(meta))
  }

  /**
   * Fixes parents that edits outside the app can leave broken: a diagram or project pointing at a
   * project that does not exist, and project parents that loop. They become top level (in memory;
   * `adoptOrphanDiagrams` then gives such diagrams a project on disk).
   */
  private repairParents(index: VaultIndex): void {
    const isProject = (id: string | null): boolean => !!id && index[id]?.type === 'project'
    for (const item of Object.values(index)) {
      if ((item.type === 'diagram' || item.type === 'project') && !isProject(item.parent))
        item.parent = null
    }
    for (const [id, item] of Object.entries(index)) {
      if (item.type !== 'project') continue
      const seen = new Set([id])
      for (let p = item.parent; p; p = index[p]?.parent ?? null) {
        if (seen.has(p)) {
          item.parent = null
          break
        }
        seen.add(p)
      }
    }
  }

  private async scanProjects(out: VaultIndex): Promise<void> {
    const base = join(this.root, PROJECT_DIR)
    let entries
    try {
      entries = await readdir(base, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const file = join(base, entry.name, PROJECT_META_FILE)
      let text: string
      let mtime: string
      try {
        text = await readFile(file, 'utf8')
        mtime = (await stat(file)).mtime.toISOString()
      } catch {
        continue // not a project folder
      }
      const meta = parseProjectMeta(text, {
        name: entry.name,
        description: '',
        parent: null,
        isDeleted: false,
        lastModified: mtime,
        deletedDate: null
      })
      const record: IndexEntry = {
        type: 'project',
        title: meta.name,
        parent: meta.parent,
        deleted: meta.isDeleted,
        lastUpdatedAt: meta.lastModified
      }
      if (meta.deletedDate) record.deletedAt = meta.deletedDate
      out[entry.name] = record
    }
  }

  private async scanNotes(dir: string, parent: string | null, out: VaultIndex): Promise<void> {
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name === ASSET_DIR) continue
      const noteDir = join(dir, entry.name)
      let text: string
      let mtime: string
      try {
        const file = join(noteDir, NOTE_FILE)
        text = await readFile(file, 'utf8')
        mtime = (await stat(file)).mtime.toISOString()
      } catch {
        continue // not a note folder
      }
      const { meta } = parseNote(text)
      const record: IndexEntry = {
        type: 'note',
        title: meta.title,
        parent,
        deleted: meta.deleted
      }
      if (meta.deleted) record.deletedAt = meta.deletedAt ?? new Date(0).toISOString()
      record.lastUpdatedAt = meta.lastUpdatedAt ?? mtime
      out[entry.name] = record
      await this.scanNotes(noteDir, entry.name, out)
    }
  }

  private async scanDiagrams(out: VaultIndex): Promise<void> {
    const base = join(this.root, 'diagrams')
    let entries
    try {
      entries = await readdir(base, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const dir = join(base, entry.name)
      let mtime: string
      try {
        mtime = (await stat(join(dir, DIAGRAM_FILE))).mtime.toISOString()
      } catch {
        continue // not a diagram folder
      }
      let metaText = ''
      try {
        metaText = await readFile(join(dir, DIAGRAM_META_FILE), 'utf8')
      } catch {
        // missing metadata.json: fall back to defaults below
      }
      const meta = parseDiagramMeta(metaText, {
        name: entry.name,
        isDeleted: false,
        lastModified: mtime,
        deletedDate: null
      })
      const record: IndexEntry = {
        type: 'diagram',
        title: meta.name,
        parent: meta.projectId ?? null,
        deleted: meta.isDeleted,
        lastUpdatedAt: meta.lastModified
      }
      if (meta.deletedDate) record.deletedAt = meta.deletedDate
      out[entry.name] = record
    }
  }

  // ---- paths ----

  /** Folder of a note: notes/<ancestor>/.../<id>. Ancestors come from the in-memory index. */
  noteDir(id: string): string {
    const chain: string[] = []
    const seen = new Set<string>()
    for (let cur: string | null = id; cur; cur = this.index[cur]?.parent ?? null) {
      if (seen.has(cur)) throw new Error(`Cycle in note parents at ${cur}`)
      seen.add(cur)
      chain.unshift(cur)
    }
    return join(this.root, 'notes', ...chain)
  }

  notePath(id: string): string {
    return join(this.noteDir(id), NOTE_FILE)
  }

  diagramDir(id: string): string {
    return join(this.root, 'diagrams', id)
  }

  diagramPath(id: string): string {
    return join(this.diagramDir(id), DIAGRAM_FILE)
  }

  diagramMetaPath(id: string): string {
    return join(this.diagramDir(id), DIAGRAM_META_FILE)
  }

  projectDir(id: string): string {
    return join(this.root, PROJECT_DIR, id)
  }

  projectMetaPath(id: string): string {
    return join(this.projectDir(id), PROJECT_META_FILE)
  }

  // ---- tree ----

  /**
   * A deleted item gets its own Archived row unless it was trashed together with its parent
   * (same deletedAt, set by the cascade). A child trashed earlier keeps its own row.
   */
  isArchiveRoot(id: string): boolean {
    const item = this.index[id]
    if (!item?.deleted) return false
    const parent = item.parent ? this.index[item.parent] : undefined
    if (!parent?.deleted) return true
    return parent.deletedAt !== item.deletedAt
  }

  getTree(): VaultTree {
    const byParent = new Map<string | null, string[]>()
    const diagrams: DiagramItem[] = []
    const projectIds: string[] = []
    let archivedCount = 0
    const liveProject = (id: string | null): id is string =>
      !!id && this.index[id]?.type === 'project' && !this.index[id].deleted
    for (const [id, item] of Object.entries(this.index)) {
      if (item.deleted) {
        if (this.isArchiveRoot(id)) archivedCount++
        continue
      }
      if (item.type === 'diagram') {
        diagrams.push({
          id,
          title: item.title,
          projectId: liveProject(item.parent) ? item.parent : null
        })
        continue
      }
      if (item.type === 'project') {
        projectIds.push(id)
        continue
      }
      const siblings = byParent.get(item.parent) ?? []
      siblings.push(id)
      byParent.set(item.parent, siblings)
    }
    const build = (parent: string | null): NoteNode[] =>
      (byParent.get(parent) ?? [])
        .map((id) => ({ id, title: this.index[id].title, children: build(id) }))
        .sort((a, b) => a.title.localeCompare(b.title))
    diagrams.sort((a, b) => a.title.localeCompare(b.title))
    const byTitle = (a: { title: string }, b: { title: string }): number =>
      a.title.localeCompare(b.title)
    const buildProject = (id: string): ProjectNode => ({
      id,
      title: this.index[id].title,
      children: projectIds
        .filter((c) => this.index[c].parent === id)
        .map(buildProject)
        .sort(byTitle),
      diagrams: diagrams.filter((d) => d.projectId === id)
    })
    const projects = projectIds
      .filter((id) => !liveProject(this.index[id].parent))
      .map(buildProject)
      .sort(byTitle)
    return { notes: build(null), diagrams, projects, archivedCount }
  }

  /** Recent notes and diagrams for the Home page, newest edit first. Deleted items are left out. */
  getHome(limit = 8): HomeData {
    const live = Object.entries(this.index).filter(([, item]) => !item.deleted)
    const subPages = new Map<string, number>()
    for (const [, item] of live) {
      if (item.type !== 'note') continue
      for (let p = item.parent; p; p = this.index[p]?.parent ?? null) {
        subPages.set(p, (subPages.get(p) ?? 0) + 1)
      }
    }
    const time = (iso: string | undefined): number => (iso ? Date.parse(iso) || 0 : 0)
    const newestFirst = (a: [string, IndexEntry], b: [string, IndexEntry]): number =>
      time(b[1].lastUpdatedAt) - time(a[1].lastUpdatedAt) || a[1].title.localeCompare(b[1].title)

    return {
      recentNotes: live
        .filter(([, item]) => item.type === 'note')
        .sort(newestFirst)
        .slice(0, limit)
        .map(([id, item]) => ({
          id,
          title: item.title,
          parentTitle: item.parent ? (this.index[item.parent]?.title ?? null) : null,
          subPageCount: subPages.get(id) ?? 0,
          lastUpdatedAt: item.lastUpdatedAt ?? new Date(0).toISOString()
        })),
      recentDiagrams: live
        .filter(([, item]) => item.type === 'diagram')
        .sort(newestFirst)
        .slice(0, limit)
        .map(([id, item]) => ({
          id,
          title: item.title,
          lastUpdatedAt: item.lastUpdatedAt ?? new Date(0).toISOString()
        }))
    }
  }
}
