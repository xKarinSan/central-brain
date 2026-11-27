import type { ItemType, VaultIndex } from '../../shared/api'

export const DEFAULT_TITLE = 'untitled'

/** Generates `untitled`, `untitled (1)`, `untitled (2)`... */
export class NamingService {
  /**
   * Smallest free default title, unique among non-deleted items of the same type.
   * Comparison ignores case, since the vault may live on a case-insensitive filesystem.
   */
  nextTitle(index: VaultIndex, type: ItemType): string {
    const taken = new Set<string>()
    for (const item of Object.values(index)) {
      if (item.type === type && !item.deleted) taken.add(item.title.trim().toLowerCase())
    }
    if (!taken.has(DEFAULT_TITLE)) return DEFAULT_TITLE
    for (let n = 1; ; n++) {
      const candidate = `${DEFAULT_TITLE} (${n})`
      if (!taken.has(candidate)) return candidate
    }
  }
}
