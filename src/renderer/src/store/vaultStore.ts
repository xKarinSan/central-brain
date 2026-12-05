import { create } from 'zustand'
import type { ItemType, VaultTree } from '@shared/api'
import { findNoteAncestors, projectPathTo } from '../lib/tree'

interface VaultState {
  tree: VaultTree | null
  /** Bookmarked note and diagram ids in order, trashed items left out. */
  bookmarks: string[]
  /** The id of the item made a moment ago, so its sidebar row can fade in. Cleared after a second. */
  justCreated: string | null
  /** Expanded note ids in the sidebar. Collapsed by default. */
  expanded: Record<string, boolean>
  refresh: () => Promise<void>
  /** Adds the bookmark, or removes it when it is already there. */
  toggleBookmark: (id: string) => Promise<void>
  /** Saves the bookmarks in a new order. */
  setBookmarks: (ids: string[]) => Promise<void>
  /** Creates an untitled item, refreshes the tree and resolves with the new id. */
  createItem: (type: ItemType, parentId?: string) => Promise<string>
  toggleExpanded: (id: string) => void
  /** Expands the projects around a diagram or project so it is visible in the tree. */
  revealProjects: (id: string) => void
  /** Expands every ancestor of a note so it is visible in the tree. */
  reveal: (noteId: string) => void
}

export const useVaultStore = create<VaultState>()((set, get) => ({
  tree: null,
  bookmarks: [],
  justCreated: null,
  expanded: {},

  refresh: async () => {
    const [tree, bookmarks] = await Promise.all([
      window.api.vault.getTree(),
      window.api.bookmarks.list()
    ])
    set({ tree, bookmarks })
  },

  setBookmarks: async (ids) => {
    set({ bookmarks: ids }) // shown at once; the saved list replaces it
    set({ bookmarks: await window.api.bookmarks.set(ids) })
  },

  toggleBookmark: async (id) => {
    const current = get().bookmarks
    await get().setBookmarks(
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id]
    )
  },

  createItem: async (type, parentId) => {
    const id = await window.api.vault.create(type, parentId)
    set({ justCreated: id }) // before the refresh, which is what adds the row
    setTimeout(() => set((s) => (s.justCreated === id ? { justCreated: null } : s)), 1000)
    await get().refresh()
    if (parentId) get().reveal(id)
    return id
  },

  toggleExpanded: (id) => set((s) => ({ expanded: { ...s.expanded, [id]: !s.expanded[id] } })),

  revealProjects: (id) => {
    const { tree } = get()
    const path = tree ? projectPathTo(tree.projects, id) : null
    if (!path || path.length === 0) return
    set((s) => {
      const expanded = { ...s.expanded }
      for (const project of path) expanded[project] = true
      return { expanded }
    })
  },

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
