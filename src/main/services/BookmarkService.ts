import { readFile } from 'fs/promises'
import { join } from 'path'
import { atomicWrite } from './atomicWrite'
import type { VaultService } from './VaultService'

/** Most bookmarks a vault keeps. A guard against a runaway caller, not a limit anyone will meet. */
export const MAX_BOOKMARKS = 500

/**
 * The bookmarked notes and diagrams of a vault, in the order the user put them, kept in
 * `.central-brain/bookmarks.json` as `{ "ids": [...] }`. The ids belong to this vault, so the list
 * lives in the vault and not in the app settings.
 *
 * An item in the trash keeps its place in the file but is not listed, so restoring it brings the
 * bookmark back. An id that no longer exists (purged) is dropped the next time the list is saved.
 */
export class BookmarkService {
  constructor(private readonly vault: VaultService) {}

  private get file(): string {
    return join(this.vault.root, '.central-brain', 'bookmarks.json')
  }

  private async load(): Promise<string[]> {
    try {
      const data = JSON.parse(await readFile(this.file, 'utf8')) as { ids?: unknown }
      if (!Array.isArray(data.ids)) return []
      return [...new Set(data.ids.filter((id): id is string => typeof id === 'string'))]
    } catch {
      return [] // no file yet, or one that is not readable: start with none
    }
  }

  /** The bookmarked items that exist and are not in the trash, in order. */
  async list(): Promise<string[]> {
    const index = this.vault.getIndex()
    return (await this.load()).filter((id) => index[id] && !index[id].deleted)
  }

  /**
   * Saves the list in the given order and resolves with the list as stored. Unknown ids and
   * repeats are dropped. Bookmarks of trashed items are kept, after the others.
   */
  set(ids: string[]): Promise<string[]> {
    return this.vault.runExclusive(async () => {
      const index = this.vault.getIndex()
      const visible = [...new Set(ids)]
        .filter((id) => index[id] && !index[id].deleted)
        .slice(0, MAX_BOOKMARKS)
      const trashed = (await this.load()).filter(
        (id) => index[id]?.deleted && !visible.includes(id)
      )
      await atomicWrite(this.file, JSON.stringify({ ids: [...visible, ...trashed] }, null, 2))
      return visible
    })
  }
}
