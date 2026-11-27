import type { ArchivedFilter, ArchivedItem } from '../../shared/api'
import type { VaultService } from './VaultService'

/**
 * Soft delete, restore and permanent delete.
 *
 * - trash: the item and every live descendant get the same deletedAt. That shared timestamp is how
 *   Archived tells "trashed with its parent" from "trashed on its own earlier". Descendants that
 *   were already in the trash keep their own deletedAt.
 * - restore: the item and all its descendants come back. If an ancestor is still in the trash, it is
 *   restored too (only the ancestors on the path), otherwise the item would be unreachable.
 * - purge: recursive delete from disk. Only items already in the trash can be purged.
 */
export class TrashService {
  constructor(private readonly vault: VaultService) {}

  trash(id: string): Promise<void> {
    return this.vault.runExclusive(async () => {
      const index = this.vault.getIndex()
      const item = index[id]
      if (!item) throw new Error(`Unknown item: ${id}`)
      if (item.deleted) throw new Error(`Already in the trash: ${id}`)

      const deletedAt = new Date().toISOString()
      const targets = this.vault.descendantIds(id).filter((d) => !index[d].deleted)
      // Deepest first: if we stop halfway, what is left is still visible and restorable.
      targets.sort((a, b) => this.vault.ancestorIds(b).length - this.vault.ancestorIds(a).length)
      for (const target of targets) await this.vault.setDeletedState(target, deletedAt)
      await this.vault.setDeletedState(id, deletedAt)
      await this.vault.saveIndex()
    })
  }

  restore(id: string): Promise<void> {
    return this.vault.runExclusive(async () => {
      const index = this.vault.getIndex()
      const item = index[id]
      if (!item) throw new Error(`Unknown item: ${id}`)
      if (!item.deleted) throw new Error(`Not in the trash: ${id}`)

      const ancestors = this.vault
        .ancestorIds(id)
        .filter((a) => index[a].deleted)
        .reverse() // top-most first
      const targets = [
        ...ancestors,
        id,
        ...this.vault.descendantIds(id).filter((d) => index[d].deleted)
      ]
      for (const target of targets) await this.vault.setDeletedState(target, null)
      await this.vault.saveIndex()
    })
  }

  purge(id: string): Promise<void> {
    return this.vault.runExclusive(async () => {
      const item = this.vault.getIndex()[id]
      if (!item) throw new Error(`Unknown item: ${id}`)
      if (!item.deleted) throw new Error(`Move to the trash before deleting permanently: ${id}`)
      await this.vault.removeFromDisk(id)
    })
  }

  /** Archived rows, most recently deleted first. Items trashed with their parent are not listed. */
  listArchived(filter: ArchivedFilter = 'all'): ArchivedItem[] {
    const index = this.vault.getIndex()
    const rows: ArchivedItem[] = []
    for (const [id, item] of Object.entries(index)) {
      if (!this.vault.isArchiveRoot(id)) continue
      if (filter === 'notes' && item.type !== 'note') continue
      if (filter === 'diagrams' && item.type !== 'diagram') continue
      rows.push({
        id,
        type: item.type,
        title: item.title,
        parentPath: this.vault
          .ancestorIds(id)
          .reverse()
          .map((a) => index[a].title),
        subPageCount: this.vault.descendantIds(id).length,
        deletedAt: item.deletedAt ?? new Date(0).toISOString()
      })
    }
    const time = (iso: string): number => Date.parse(iso) || 0
    return rows.sort(
      (a, b) => time(b.deletedAt) - time(a.deletedAt) || a.title.localeCompare(b.title)
    )
  }
}
