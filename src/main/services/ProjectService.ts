import { readFile } from 'fs/promises'
import type { ProjectContent } from '../../shared/api'
import { atomicWrite } from './atomicWrite'
import {
  MAX_PROJECT_DESCRIPTION,
  parseProjectMeta,
  serializeProjectMeta,
  type ProjectMeta
} from './projectMeta'
import type { VaultService } from './VaultService'

/** Reads and edits a project's name and description. Both live in the project's metadata.json. */
export class ProjectService {
  constructor(private readonly vault: VaultService) {}

  private entry(id: string): { title: string; deleted: boolean; parent: string | null } {
    const item = this.vault.getIndex()[id]
    if (!item || item.type !== 'project') throw new Error(`Unknown project: ${id}`)
    return item
  }

  private async readMeta(id: string): Promise<ProjectMeta> {
    const item = this.entry(id)
    let text = ''
    try {
      text = await readFile(this.vault.projectMetaPath(id), 'utf8')
    } catch {
      // missing metadata.json: rebuilt from the index entry
    }
    return parseProjectMeta(text, {
      name: item.title,
      description: '',
      parent: item.parent,
      isDeleted: item.deleted,
      lastModified: new Date().toISOString(),
      deletedDate: null
    })
  }

  async read(id: string): Promise<ProjectContent> {
    const item = this.entry(id)
    const meta = await this.readMeta(id)
    return { id, name: item.title, description: meta.description, deleted: item.deleted }
  }

  /** Renames and/or sets the description. Omitted fields stay as they are. */
  update(id: string, changes: { name?: string; description?: string }): Promise<void> {
    return this.vault.runExclusive(async () => {
      this.entry(id)
      if (changes.name !== undefined && changes.name.trim() === '') throw new Error('Invalid name')
      if (changes.description !== undefined && changes.description.length > MAX_PROJECT_DESCRIPTION)
        throw new Error('The description is too long')
      const meta = await this.readMeta(id)
      const now = new Date().toISOString()
      const next: ProjectMeta = {
        ...meta,
        name: changes.name === undefined ? meta.name : changes.name.trim(),
        description: changes.description ?? meta.description,
        lastModified: now
      }
      await atomicWrite(this.vault.projectMetaPath(id), serializeProjectMeta(next))
      const entry = this.vault.getIndex()[id]
      entry.title = next.name
      entry.lastUpdatedAt = now
      await this.vault.saveIndex()
    })
  }
}
