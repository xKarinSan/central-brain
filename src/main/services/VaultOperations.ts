import { randomUUID } from 'crypto'
import { cp, mkdir, readdir, readFile, rename, rm } from 'fs/promises'
import { join } from 'path'
import type { IndexEntry } from '../../shared/api'
import { atomicWrite } from './atomicWrite'
import { addChildLink, removeChildLink, remapChildLinks } from './childLinks'
import { parseDiagramMeta, serializeDiagramMeta } from './diagramMeta'
import { parseNote, serializeNote } from './frontmatter'
import { parseProjectMeta, serializeProjectMeta } from './projectMeta'
import type { VaultService } from './VaultService'

const COPY_SUFFIX = ' copy'

/** Moves a folder. A rename is tried first; it can fail on Windows while a watcher holds the folder. */
async function moveDir(from: string, to: string): Promise<void> {
  await mkdir(join(to, '..'), { recursive: true })
  try {
    await rename(from, to)
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EXDEV' && code !== 'EACCES') throw err
    await cp(from, to, { recursive: true })
    await rm(from, { recursive: true, force: true })
  }
}

/**
 * Moving and duplicating notes, diagrams and projects.
 *
 * - Notes move between notes (or to the top level), with the child link taken out of the old
 *   parent's file and put in the new one's. A diagram moves between projects; a project between
 *   projects (or to the top level). Nothing can move into itself or into what it contains.
 * - Duplicating copies the item and everything live inside it under new uuids. Children that are in
 *   the trash are left out, so a copy is never partly in the trash.
 */
export class VaultOperations {
  constructor(private readonly vault: VaultService) {}

  // ---- move ----

  move(id: string, newParentId: string | null): Promise<void> {
    return this.vault.runExclusive(async () => {
      const index = this.vault.getIndex()
      const item = index[id]
      if (!item) throw new Error(`Unknown item: ${id}`)
      if (item.deleted) throw new Error(`Restore it before moving it: ${id}`)
      const target = newParentId ?? null
      if (target === item.parent) return
      if (target) {
        const parent = index[target]
        const wanted = item.type === 'note' ? 'note' : 'project'
        if (!parent || parent.type !== wanted || parent.deleted)
          throw new Error(`Cannot move into ${target}`)
        if (target === id || this.vault.descendantIds(id).includes(target))
          throw new Error('Cannot move an item into itself or into what it contains')
      } else if (item.type === 'diagram') {
        throw new Error('A diagram has to be in a project')
      }

      if (item.type === 'note') await this.moveNote(id, item, target)
      else if (item.type === 'project') await this.moveProject(id, item, target)
      else await this.moveDiagram(id, item, target as string)
      await this.vault.saveIndex()
    })
  }

  private async moveNote(id: string, item: IndexEntry, target: string | null): Promise<void> {
    const oldParent = item.parent
    const from = this.vault.noteDir(id)
    const base = target ? this.vault.noteDir(target) : join(this.vault.root, 'notes')
    await moveDir(from, join(base, id))
    item.parent = target
    // The folder is the truth. The links are kept in step on a best-effort basis.
    if (target) await this.editBody(target, (body) => addChildLink(body, id, item.title))
    if (oldParent) await this.editBody(oldParent, (body) => removeChildLink(body, id))
  }

  private async moveProject(id: string, item: IndexEntry, target: string | null): Promise<void> {
    await this.rewriteProjectParent(id, item, target)
    item.parent = target
  }

  private async rewriteProjectParent(
    id: string,
    item: IndexEntry,
    parent: string | null
  ): Promise<void> {
    const file = this.vault.projectMetaPath(id)
    const meta = parseProjectMeta(await readFile(file, 'utf8').catch(() => ''), {
      name: item.title,
      description: '',
      parent: item.parent,
      isDeleted: item.deleted,
      lastModified: item.lastUpdatedAt ?? new Date().toISOString(),
      deletedDate: item.deletedAt ?? null
    })
    await atomicWrite(file, serializeProjectMeta({ ...meta, parent }))
  }

  private async moveDiagram(id: string, item: IndexEntry, project: string): Promise<void> {
    await this.rewriteDiagramProject(id, item, project)
    item.parent = project
  }

  private async rewriteDiagramProject(
    id: string,
    item: IndexEntry,
    projectId: string
  ): Promise<void> {
    const file = this.vault.diagramMetaPath(id)
    const meta = parseDiagramMeta(await readFile(file, 'utf8').catch(() => ''), {
      name: item.title,
      isDeleted: item.deleted,
      lastModified: item.lastUpdatedAt ?? new Date().toISOString(),
      deletedDate: item.deletedAt ?? null
    })
    await atomicWrite(file, serializeDiagramMeta({ ...meta, projectId }))
  }

  /** Edits a note's body without touching its frontmatter or lastUpdatedAt. Best effort. */
  private async editBody(noteId: string, edit: (body: string) => string): Promise<void> {
    try {
      const file = this.vault.notePath(noteId)
      const { meta, body } = parseNote(await readFile(file, 'utf8'))
      const next = edit(body)
      if (next !== body) await atomicWrite(file, serializeNote(meta, next))
    } catch {
      // a missing parent file is not worth failing the move for
    }
  }

  // ---- duplicate ----

  /** Copies an item and what is live inside it. Resolves with the id of the copy. */
  duplicate(id: string): Promise<string> {
    return this.vault.runExclusive(async () => {
      const index = this.vault.getIndex()
      const item = index[id]
      if (!item) throw new Error(`Unknown item: ${id}`)
      if (item.deleted) throw new Error(`Restore it before duplicating it: ${id}`)
      const now = new Date().toISOString()
      const created: string[] = []
      try {
        let copy: string
        if (item.type === 'note') {
          copy = await this.copyNote(id, item.parent, now, true, created)
          if (item.parent)
            await this.editBody(item.parent, (body) =>
              addChildLink(body, copy, index[copy].title, id)
            )
        } else if (item.type === 'project') {
          copy = await this.copyProject(id, item.parent, now, true, created)
        } else {
          copy = await this.copyDiagram(id, item.parent as string, now, true, created)
        }
        await this.vault.saveIndex()
        return copy
      } catch (err) {
        await this.discard(created)
        throw err
      }
    })
  }

  /** Removes what a failed duplicate had made, folders and index entries. */
  private async discard(ids: string[]): Promise<void> {
    const index = this.vault.getIndex()
    // The top item's folder holds the rest for notes; others have a folder each.
    for (const id of [...ids].reverse()) {
      const type = index[id]?.type
      if (!type) continue
      try {
        const dir =
          type === 'note'
            ? this.vault.noteDir(id)
            : type === 'project'
              ? this.vault.projectDir(id)
              : this.vault.diagramDir(id)
        await rm(dir, { recursive: true, force: true })
      } catch {
        // already gone
      }
    }
    for (const id of ids) delete index[id]
  }

  private async copyNote(
    oldId: string,
    parent: string | null,
    now: string,
    top: boolean,
    created: string[]
  ): Promise<string> {
    const index = this.vault.getIndex()
    const old = index[oldId]
    const newId = randomUUID()
    const from = this.vault.noteDir(oldId)
    const to = join(parent ? this.vault.noteDir(parent) : join(this.vault.root, 'notes'), newId)
    const children = Object.entries(index).filter(
      ([, c]) => c.parent === oldId && c.type === 'note'
    )
    const childIds = new Set(children.map(([cid]) => cid))

    await mkdir(to, { recursive: true })
    index[newId] = {
      type: 'note',
      title: top ? `${old.title}${COPY_SUFFIX}` : old.title,
      parent,
      deleted: false,
      lastUpdatedAt: now
    }
    created.push(newId)
    for (const entry of await readdir(from, { withFileTypes: true })) {
      if (entry.isDirectory() && childIds.has(entry.name)) continue // children are copied below
      await cp(join(from, entry.name), join(to, entry.name), { recursive: true })
    }

    const mapped = new Map<string, string>()
    for (const [childId, child] of children) {
      if (!child.deleted)
        mapped.set(childId, await this.copyNote(childId, newId, now, false, created))
    }

    const file = join(to, 'main.md')
    const { meta, body } = parseNote(await readFile(file, 'utf8'))
    let next = remapChildLinks(body, mapped)
    for (const [childId, child] of children)
      if (child.deleted) next = removeChildLink(next, childId)
    await atomicWrite(
      file,
      serializeNote(
        {
          ...meta,
          title: index[newId].title,
          deleted: false,
          deletedAt: undefined,
          lastUpdatedAt: now
        },
        next
      )
    )
    return newId
  }

  private async copyDiagram(
    oldId: string,
    project: string,
    now: string,
    top: boolean,
    created: string[]
  ): Promise<string> {
    const index = this.vault.getIndex()
    const old = index[oldId]
    const newId = randomUUID()
    const title = top ? `${old.title}${COPY_SUFFIX}` : old.title
    await cp(this.vault.diagramDir(oldId), this.vault.diagramDir(newId), { recursive: true })
    index[newId] = { type: 'diagram', title, parent: project, deleted: false, lastUpdatedAt: now }
    created.push(newId)
    const meta = parseDiagramMeta(
      await readFile(this.vault.diagramMetaPath(oldId), 'utf8').catch(() => ''),
      {
        name: old.title,
        isDeleted: false,
        lastModified: now,
        deletedDate: null
      }
    )
    await atomicWrite(
      this.vault.diagramMetaPath(newId),
      serializeDiagramMeta({
        ...meta,
        name: title,
        isDeleted: false,
        deletedDate: null,
        lastModified: now,
        projectId: project
      })
    )
    return newId
  }

  private async copyProject(
    oldId: string,
    parent: string | null,
    now: string,
    top: boolean,
    created: string[]
  ): Promise<string> {
    const index = this.vault.getIndex()
    const old = index[oldId]
    const newId = randomUUID()
    const title = top ? `${old.title}${COPY_SUFFIX}` : old.title
    const meta = parseProjectMeta(
      await readFile(this.vault.projectMetaPath(oldId), 'utf8').catch(() => ''),
      {
        name: old.title,
        description: '',
        parent: old.parent,
        isDeleted: false,
        lastModified: now,
        deletedDate: null
      }
    )
    await atomicWrite(
      this.vault.projectMetaPath(newId),
      serializeProjectMeta({
        ...meta,
        name: title,
        parent,
        isDeleted: false,
        deletedDate: null,
        lastModified: now
      })
    )
    index[newId] = { type: 'project', title, parent, deleted: false, lastUpdatedAt: now }
    created.push(newId)
    for (const [childId, child] of Object.entries(index)) {
      if (child.parent !== oldId || child.deleted || childId === newId) continue
      if (child.type === 'diagram') await this.copyDiagram(childId, newId, now, false, created)
      else if (child.type === 'project') await this.copyProject(childId, newId, now, false, created)
    }
    return newId
  }
}
