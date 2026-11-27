import { randomUUID } from 'crypto'
import { readFile } from 'fs/promises'
import { extname, join } from 'path'
import { IMAGE_EXTENSIONS, MAX_IMAGE_BYTES, type NoteContent } from '../../shared/api'
import { atomicWrite } from './atomicWrite'
import { parseNote, serializeNote } from './frontmatter'
import type { VaultService } from './VaultService'

/** Reads and saves the content of a note. Titles live in the frontmatter and in the index. */
export class NoteService {
  constructor(private readonly vault: VaultService) {}

  async read(id: string): Promise<NoteContent> {
    const item = this.vault.getIndex()[id]
    if (!item || item.type !== 'note') throw new Error(`Unknown note: ${id}`)
    const { meta, body } = parseNote(await readFile(this.vault.notePath(id), 'utf8'))
    return { id, title: meta.title || item.title, markdown: body, deleted: item.deleted }
  }

  /**
   * Writes the body (and the title when given) atomically and stamps lastUpdatedAt. A title change
   * also updates the index, which is what the sidebar and breadcrumb read.
   */
  save(id: string, markdown: string, title?: string): Promise<string> {
    return this.vault.runExclusive(async () => {
      const index = this.vault.getIndex()
      const item = index[id]
      if (!item || item.type !== 'note') throw new Error(`Unknown note: ${id}`)
      const file = this.vault.notePath(id)
      const { meta } = parseNote(await readFile(file, 'utf8'))
      const now = new Date().toISOString()
      const nextTitle = title === undefined ? meta.title || item.title : title
      await atomicWrite(
        file,
        serializeNote({ ...meta, title: nextTitle, lastUpdatedAt: now }, markdown)
      )
      item.title = nextTitle
      item.lastUpdatedAt = now
      await this.vault.saveIndex()
      return now
    })
  }

  /** Lowercase extension of an allowed image name, or null. */
  static imageExtension(fileName: string): string | null {
    const ext = extname(fileName).slice(1).toLowerCase()
    return (IMAGE_EXTENSIONS as readonly string[]).includes(ext) ? ext : null
  }

  /** Copies image bytes into the note's files/ folder under a fresh name. Returns `files/<name>`. */
  async addImage(id: string, bytes: Uint8Array, fileName: string): Promise<string> {
    const item = this.vault.getIndex()[id]
    if (!item || item.type !== 'note') throw new Error(`Unknown note: ${id}`)
    const ext = NoteService.imageExtension(fileName)
    if (!ext) throw new Error('Unsupported image type. Use PNG, JPG, GIF, WebP or SVG.')
    if (bytes.byteLength === 0) throw new Error('The image is empty')
    if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error('The image is larger than 25 MB')
    const name = `${randomUUID()}.${ext === 'jpeg' ? 'jpg' : ext}`
    await atomicWrite(join(this.vault.noteDir(id), 'files', name), bytes)
    return `files/${name}`
  }

  /** Absolute path of an image in a note's files/ folder, or null if the request is not valid. */
  imagePath(id: string, name: string): string | null {
    const item = this.vault.getIndex()[id]
    if (!item || item.type !== 'note') return null
    if (name !== name.replace(/[\\/]/g, '') || name.startsWith('.')) return null
    if (!NoteService.imageExtension(name)) return null
    return join(this.vault.noteDir(id), 'files', name)
  }
}
