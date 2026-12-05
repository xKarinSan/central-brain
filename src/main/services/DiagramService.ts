import { copyFile, readFile, rm } from 'fs/promises'
import { join } from 'path'
import type { DiagramContent } from '../../shared/api'
import { atomicWrite } from './atomicWrite'
import { parseDiagramMeta, serializeDiagramMeta } from './diagramMeta'
import type { VaultService } from './VaultService'

const THUMBNAIL_FILE = 'thumbnail.svg'
/** Largest scene file the app accepts in one save. Images are embedded in it as data URLs. */
export const MAX_SCENE_BYTES = 200 * 1024 * 1024

/** True when the text is JSON that looks like an Excalidraw scene file. */
export function isExcalidrawScene(text: string): boolean {
  try {
    const parsed: unknown = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object') return false
    const scene = parsed as Record<string, unknown>
    return scene.type === 'excalidraw' && Array.isArray(scene.elements)
  } catch {
    return false
  }
}

/** Reads and saves a diagram's scene file. The name and deleted state live in metadata.json. */
export class DiagramService {
  constructor(private readonly vault: VaultService) {}

  private entry(id: string): { title: string; deleted: boolean; parent: string | null } {
    const item = this.vault.getIndex()[id]
    if (!item || item.type !== 'diagram') throw new Error(`Unknown diagram: ${id}`)
    return item
  }

  /** The scene file as text. The renderer parses it, so a damaged file can be reported there. */
  async read(id: string): Promise<DiagramContent> {
    const item = this.entry(id)
    return {
      id,
      name: item.title,
      json: await readFile(this.vault.diagramPath(id), 'utf8'),
      deleted: item.deleted
    }
  }

  /**
   * Writes the scene atomically (and the name, and the thumbnail, when given), then stamps
   * lastModified in metadata.json and in the index. Resolves with the new timestamp (ISO).
   */
  save(id: string, json: string, name?: string, thumbnail?: string | null): Promise<string> {
    return this.vault.runExclusive(async () => {
      const item = this.entry(id)
      if (json.length > MAX_SCENE_BYTES) throw new Error('The diagram is too large to save')
      if (!isExcalidrawScene(json)) throw new Error('Not an Excalidraw scene')
      const now = new Date().toISOString()
      let text = ''
      try {
        text = await readFile(this.vault.diagramMetaPath(id), 'utf8')
      } catch {
        // missing metadata.json: rebuilt from the index entry
      }
      const meta = parseDiagramMeta(text, {
        name: item.title,
        isDeleted: item.deleted,
        lastModified: now,
        deletedDate: null,
        projectId: item.parent
      })
      const nextName = name === undefined ? meta.name : name
      await atomicWrite(this.vault.diagramPath(id), json)
      await atomicWrite(
        this.vault.diagramMetaPath(id),
        serializeDiagramMeta({ ...meta, name: nextName, lastModified: now })
      )
      const thumbnailFile = join(this.vault.diagramDir(id), THUMBNAIL_FILE)
      if (thumbnail === null) await rm(thumbnailFile, { force: true })
      else if (thumbnail !== undefined) await atomicWrite(thumbnailFile, thumbnail)
      const entry = this.vault.getIndex()[id]
      entry.title = nextName
      entry.lastUpdatedAt = now
      await this.vault.saveIndex()
      return now
    })
  }

  /**
   * Creates a diagram from an Excalidraw scene file's text (an export from excalidraw.com or from
   * this app). The scene is stored as is, under a fresh id, named after the file. Throws when the
   * text is not an Excalidraw scene or is too large; nothing is written then. Into `projectId`
   * when given, otherwise into a project of its own.
   */
  async importScene(json: string, fileName: string, projectId?: string | null): Promise<string> {
    if (json.length > MAX_SCENE_BYTES) throw new Error('The file is too large to import')
    if (!isExcalidrawScene(json)) throw new Error('Not an Excalidraw scene')
    const name = fileName
      .replace(/\.excalidraw$/i, '')
      .trim()
      .slice(0, 120)
    const id = await this.vault.createItem('diagram', projectId)
    await this.save(id, json, name || undefined, null)
    return id
  }

  /** The cached thumbnail (SVG text), or null when there is none yet. */
  async thumbnail(id: string): Promise<string | null> {
    this.entry(id)
    try {
      return await readFile(join(this.vault.diagramDir(id), THUMBNAIL_FILE), 'utf8')
    } catch {
      return null
    }
  }

  /** Copies the saved scene file to a path the user picked. */
  async exportScene(id: string, target: string): Promise<void> {
    this.entry(id)
    await copyFile(this.vault.diagramPath(id), target)
  }
}
