import { create } from 'zustand'
import type { ItemType, VaultTree } from '@shared/api'
import { findNoteAncestors } from '../lib/tree'

interface VaultState {
  tree: VaultTree | null
  /** Expanded note ids in the sidebar. Collapsed by default. */
  expanded: Record<string, boolean>
  refresh: () => Promise<void>
  /** Creates an untitled item, refreshes the tree and resolves with the new id. */
  createItem: (type: ItemType, parentId?: string) => Promise<string>
  toggleExpanded: (id: string) => void
  /** Expands every ancestor of a note so it is visible in the tree. */
  reveal: (noteId: string) => void
}

export const useVaultStore = create<VaultState>()((set, get) => ({
  tree: null,
  expanded: {},

  refresh: async () => {
    set({ tree: await window.api.vault.getTree() })
  },

  createItem: async (type, parentId) => {
    const id = await window.api.vault.create(type, parentId)
    await get().refresh()
    if (parentId) get().reveal(id)
    return id
  },

  toggleExpanded: (id) => set((s) => ({ expanded: { ...s.expanded, [id]: !s.expanded[id] } })),

  reveal: (noteId) => {
    const { tree } = get()
    const ancestors = tree ? findNoteAncestors(tree.notes, noteId) : null
    if (!ancestors || ancestors.length === 0) return
    set((s) => {
      const expanded = { ...s.expanded }
      for (const id of ancestors) expanded[id] = true
      return { expanded }
    })
  }
}))
