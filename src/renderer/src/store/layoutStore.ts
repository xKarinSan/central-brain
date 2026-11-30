import { create } from 'zustand'

const KEY = 'central-brain.sidebarOpen'

type ReadableStorage = Pick<Storage, 'getItem'>
type WritableStorage = Pick<Storage, 'setItem'>

/** Whether the sidebar starts open. It is open unless the user collapsed it last time. */
export function loadSidebarOpen(storage?: ReadableStorage): boolean {
  try {
    return (storage ?? window.localStorage).getItem(KEY) !== 'false'
  } catch {
    return true // no storage (private mode, tests): the default
  }
}

export function saveSidebarOpen(open: boolean, storage?: WritableStorage): void {
  try {
    ;(storage ?? window.localStorage).setItem(KEY, String(open))
  } catch {
    // not remembered; the sidebar still works for this session
  }
}

export type Theme = 'dark' | 'light'

const THEME_KEY = 'central-brain.theme'

/** The colour mode. Dark unless the user switched to light last time. */
export function loadTheme(storage?: ReadableStorage): Theme {
  try {
    return (storage ?? window.localStorage).getItem(THEME_KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark' // no storage (private mode, tests): the default
  }
}

export function saveTheme(theme: Theme, storage?: WritableStorage): void {
  try {
    ;(storage ?? window.localStorage).setItem(THEME_KEY, theme)
  } catch {
    // not remembered; the mode still applies for this session
  }
}

/**
 * Puts the mode on <html>, where the theme's CSS variables read it. The PDF print route is always
 * light: an exported page should look like paper, whatever the screen shows.
 */
export function applyTheme(theme: Theme, isPrint: boolean, root?: HTMLElement): void {
  ;(root ?? document.documentElement).classList.toggle('dark', theme === 'dark' && !isPrint)
}

interface LayoutState {
  sidebarOpen: boolean
  toggleSidebar: () => void
  theme: Theme
  toggleTheme: () => void
  /** Whether the search dialog is open. Not remembered across restarts. */
  searchOpen: boolean
  setSearchOpen: (open: boolean) => void
}

/** Layout choices that outlive a restart. They are about this window, not the vault. */
export const useLayoutStore = create<LayoutState>()((set, get) => ({
  sidebarOpen: loadSidebarOpen(),
  toggleSidebar: () => {
    const open = !get().sidebarOpen
    saveSidebarOpen(open)
    set({ sidebarOpen: open })
  },
  theme: loadTheme(),
  toggleTheme: () => {
    const theme: Theme = get().theme === 'dark' ? 'light' : 'dark'
    saveTheme(theme)
    // Before the re-render, so anything that reads the page's mode while rendering sees the new one.
    applyTheme(theme, window.location.hash.startsWith('#/print/'))
    set({ theme })
  },
  searchOpen: false,
  setSearchOpen: (searchOpen) => set({ searchOpen })
}))

/** True for the sidebar shortcut: Ctrl+\ (Cmd+\ on a Mac), as in Notion. */
export function isSidebarShortcut(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>
): boolean {
  return e.key === '\\' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey
}
