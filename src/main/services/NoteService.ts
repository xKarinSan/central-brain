import { readFile } from 'fs/promises'
import type { NoteContent } from '../../shared/api'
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
}
