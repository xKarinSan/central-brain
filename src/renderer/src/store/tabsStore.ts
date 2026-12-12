import { create } from 'zustand'
import type { VaultTree } from '@shared/api'
import { findNote, findProject } from '../lib/tree'
import { isPrintPath } from './layoutStore'

/** One open tab: the route it shows. The route is the only thing a tab remembers. */
export interface Tab {
  id: string
  path: string
}

export interface TabsState {
  tabs: Tab[]
  activeId: string
}

let counter = 0
export const newTabId = (): string => `tab-${Date.now().toString(36)}-${(counter++).toString(36)}`

/** A single Home tab: where the app starts, and what is left after the last tab closes. */
export function initialTabs(path = '/'): TabsState {
  const tab = { id: newTabId(), path }
  return { tabs: [tab], activeId: tab.id }
}

export function activeTab(state: TabsState): Tab {
  return state.tabs.find((t) => t.id === state.activeId) ?? state.tabs[0]
}

/** Adds a tab right of the active one and makes it the active tab. */
export function openTab(state: TabsState, path: string, id: string = newTabId()): TabsState {
  const at = state.tabs.findIndex((t) => t.id === state.activeId)
  const tabs = [...state.tabs]
  tabs.splice(at < 0 ? tabs.length : at + 1, 0, { id, path })
  return { tabs, activeId: id }
}

/**
 * Closes a tab. When it was the active one, the tab to its right takes over (the one to its left
 * when it was last). Closing the only tab leaves a single Home tab.
 */
export function closeTab(state: TabsState, id: string): TabsState {
  const at = state.tabs.findIndex((t) => t.id === id)
  if (at < 0) return state
  const tabs = state.tabs.filter((t) => t.id !== id)
  if (tabs.length === 0) return initialTabs()
  if (id !== state.activeId) return { tabs, activeId: state.activeId }
  return { tabs, activeId: tabs[Math.min(at, tabs.length - 1)].id }
}

/** Points the active tab at another route (a plain click or link replaces the current tab). */
export function setActivePath(state: TabsState, path: string): TabsState {
  if (activeTab(state).path === path) return state
  return {
    ...state,
    tabs: state.tabs.map((t) => (t.id === state.activeId ? { ...t, path } : t))
  }
}

export function activateTab(state: TabsState, id: string): TabsState {
  return state.tabs.some((t) => t.id === id) ? { ...state, activeId: id } : state
}

/** The next (step 1) or previous (step -1) tab, wrapping around. */
export function cycleTab(state: TabsState, step: 1 | -1): TabsState {
  const at = state.tabs.findIndex((t) => t.id === state.activeId)
  const next = (at + step + state.tabs.length) % state.tabs.length
  return { ...state, activeId: state.tabs[next].id }
}

/** The tab for Ctrl+1 to Ctrl+9 (`index` 0 to 8). Nine always means the last tab, as in browsers. */
export function tabAt(state: TabsState, index: number): Tab | null {
  if (index === 8) return state.tabs[state.tabs.length - 1] ?? null
  return state.tabs[index] ?? null
}

export function moveTab(state: TabsState, from: number, to: number): TabsState {
  const n = state.tabs.length
  if (from === to || from < 0 || to < 0 || from >= n || to >= n) return state
  const tabs = [...state.tabs]
  const [moved] = tabs.splice(from, 1)
  tabs.splice(to, 0, moved)
  return { ...state, tabs }
}

/** Closes the other tabs that show `path` (for an item just trashed). The active tab is left alone. */
export function closeTabsFor(state: TabsState, path: string): TabsState {
  const tabs = state.tabs.filter((t) => t.id === state.activeId || t.path !== path)
  return tabs.length === state.tabs.length ? state : { ...state, tabs }
}

export type TabShortcut = 'new' | 'close' | 'next' | 'prev' | { index: number }

type KeyEventLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>

/**
 * The tab shortcut a key press is, or null. Ctrl+T new, Ctrl+W close, Ctrl+Tab and Ctrl+Shift+Tab
 * (or Ctrl+PageDown and Ctrl+PageUp) next and previous, Ctrl+1 to 9 jump. Cmd works for the
 * letters and digits on a Mac. Exact modifiers, so the editor's Ctrl+Shift and Ctrl+Alt keys stay
 * its own.
 */
export function tabShortcut(e: KeyEventLike): TabShortcut | null {
  if (e.altKey) return null
  const mod = e.ctrlKey || e.metaKey
  if (!mod) return null
  if (e.key === 'Tab') return e.ctrlKey && !e.metaKey ? (e.shiftKey ? 'prev' : 'next') : null
  if (e.shiftKey) return null
  if (e.key === 'PageDown') return e.ctrlKey && !e.metaKey ? 'next' : null
  if (e.key === 'PageUp') return e.ctrlKey && !e.metaKey ? 'prev' : null
  const key = e.key.toLowerCase()
  if (key === 't') return 'new'
  if (key === 'w') return 'close'
  if (/^[1-9]$/.test(key)) return { index: Number(key) - 1 }
  return null
}

export type TabTarget =
  | { kind: 'home' }
  | { kind: 'archived' }
  | { kind: 'note' | 'diagram' | 'project' | 'browser'; id: string }
  | { kind: 'other' }

/** A browser tab (plan 10). Its page lives only while the app runs, so it is never saved. */
export const isBrowserPath = (path: string): boolean => /^\/browser\/[^/]+\/?$/.test(path)

/** A route that is not remembered between runs: print pages and browser tabs. */
const isUnsavedPath = (path: string): boolean => isPrintPath(path) || isBrowserPath(path)

let browserCounter = 0
/** The route of a new browser tab. The id is random and never holds an address. */
export const newBrowserPath = (): string =>
  `/browser/b${Date.now().toString(36)}${(browserCounter++).toString(36)}`

export function parseTabPath(path: string): TabTarget {
  if (path === '/' || path === '') return { kind: 'home' }
  if (path === '/archived') return { kind: 'archived' }
  const m = /^\/(note|diagram|project|browser)\/([^/]+)\/?$/.exec(path)
  if (m)
    return {
      kind: m[1] as 'note' | 'diagram' | 'project' | 'browser',
      id: decodeURIComponent(m[2])
    }
  return { kind: 'other' }
}

/** What a tab is called. Items come from the live tree, so a rename shows at once. */
export function tabTitle(path: string, tree: VaultTree | null): string {
  const target = parseTabPath(path)
  switch (target.kind) {
    case 'home':
      return 'Home'
    case 'archived':
      return 'Archived'
    case 'other':
      return 'Page'
    case 'browser':
      return 'Browser'
    default: {
      if (!tree) return ''
      const found =
        target.kind === 'note'
          ? findNote(tree.notes, target.id)
          : target.kind === 'project'
            ? findProject(tree.projects, target.id)
            : tree.diagrams.find((d) => d.id === target.id)
      return found ? found.title || 'Untitled' : 'Not found'
    }
  }
}

const KEY = 'central-brain.tabs'

type ReadableStorage = Pick<Storage, 'getItem'>
type WritableStorage = Pick<Storage, 'setItem'>

/** Remembers the tabs, with the vault they belong to. Print routes are never kept. */
export function saveTabs(vaultPath: string, state: TabsState, storage?: WritableStorage): void {
  const tabs = state.tabs.filter((t) => !isUnsavedPath(t.path))
  if (tabs.length === 0) return
  const activeId = tabs.some((t) => t.id === state.activeId) ? state.activeId : tabs[0].id
  try {
    ;(storage ?? window.localStorage).setItem(KEY, JSON.stringify({ vaultPath, tabs, activeId }))
  } catch {
    // not remembered; the tabs still work for this session
  }
}

/** The saved tabs for this vault, or null when there are none, they are for another vault, or damaged. */
export function loadTabs(vaultPath: string, storage?: ReadableStorage): TabsState | null {
  try {
    const raw = (storage ?? window.localStorage).getItem(KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as {
      vaultPath?: unknown
      tabs?: unknown
      activeId?: unknown
    }
    if (data.vaultPath !== vaultPath || !Array.isArray(data.tabs)) return null
    const tabs: Tab[] = data.tabs.filter(
      (t): t is Tab =>
        !!t &&
        typeof t.id === 'string' &&
        typeof t.path === 'string' &&
        t.path.startsWith('/') &&
        !isUnsavedPath(t.path)
    )
    if (tabs.length === 0) return null
    const activeId = tabs.some((t) => t.id === data.activeId)
      ? (data.activeId as string)
      : tabs[0].id
    return { tabs, activeId }
  } catch {
    return null // no storage (private mode, tests), or not JSON
  }
}

interface TabsStore extends TabsState {
  /** The vault the tabs belong to; null until restored, and nothing is saved before then. */
  vaultPath: string | null
  /**
   * Loads the saved tabs for this vault. A route other than Home that the window is already on
   * (a reload, a link) wins over the saved active tab.
   */
  restore: (vaultPath: string, currentPath: string) => void
  open: (path: string) => void
  close: (id: string) => void
  activate: (id: string) => void
  setPath: (path: string) => void
  cycle: (step: 1 | -1) => void
  move: (from: number, to: number) => void
  closeFor: (path: string) => void
}

export const useTabsStore = create<TabsStore>()((set, get) => {
  /** Applies a new state and saves it. */
  const commit = (next: TabsState): void => {
    const { vaultPath, tabs, activeId } = get()
    if (next.tabs === tabs && next.activeId === activeId) return
    set({ tabs: next.tabs, activeId: next.activeId })
    if (vaultPath) saveTabs(vaultPath, next)
  }
  const state = (): TabsState => ({ tabs: get().tabs, activeId: get().activeId })

  return {
    ...initialTabs(),
    vaultPath: null,
    restore: (vaultPath, currentPath) => {
      let next = loadTabs(vaultPath) ?? initialTabs(currentPath)
      if (currentPath !== '/' && !isUnsavedPath(currentPath))
        next = setActivePath(next, currentPath)
      set({ vaultPath, tabs: next.tabs, activeId: next.activeId })
      saveTabs(vaultPath, next)
    },
    open: (path) => commit(openTab(state(), path)),
    close: (id) => commit(closeTab(state(), id)),
    activate: (id) => commit(activateTab(state(), id)),
    setPath: (path) => commit(setActivePath(state(), path)),
    cycle: (step) => commit(cycleTab(state(), step)),
    move: (from, to) => commit(moveTab(state(), from, to)),
    closeFor: (path) => commit(closeTabsFor(state(), path))
  }
})
