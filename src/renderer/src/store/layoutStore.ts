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

export const SIDEBAR_DEFAULT_WIDTH = 260
export const SIDEBAR_MIN_WIDTH = 200
/** Twice the default width. */
export const SIDEBAR_MAX_WIDTH = 520
const WIDTH_KEY = 'central-brain.sidebarWidth'

/**
 * Keeps a sidebar width between the minimum and the maximum, and never more than half the window
 * (when the window width is given), so the page next to it stays usable. Not a number: the default.
 */
export function clampSidebarWidth(width: number, windowWidth?: number): number {
  if (!Number.isFinite(width)) return SIDEBAR_DEFAULT_WIDTH
  const max = windowWidth
    ? Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, Math.floor(windowWidth / 2)))
    : SIDEBAR_MAX_WIDTH
  return Math.round(Math.min(max, Math.max(SIDEBAR_MIN_WIDTH, width)))
}

/** The saved sidebar width, or the default when there is none or it is not a number. */
export function loadSidebarWidth(storage?: ReadableStorage): number {
  try {
    const raw = (storage ?? window.localStorage).getItem(WIDTH_KEY)
    return raw === null ? SIDEBAR_DEFAULT_WIDTH : clampSidebarWidth(Number(raw))
  } catch {
    return SIDEBAR_DEFAULT_WIDTH // no storage (private mode, tests): the default
  }
}

export function saveSidebarWidth(width: number, storage?: WritableStorage): void {
  try {
    ;(storage ?? window.localStorage).setItem(WIDTH_KEY, String(width))
  } catch {
    // not remembered; the width still applies for this session
  }
}

/** Whether a route (`/print/<id>`, or the same after a `#`) is a page that gets printed to PDF. */
export const isPrintPath = (path: string): boolean => /^#?\/print(-project)?\//.test(path)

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
  const el = root ?? document.documentElement
  el.classList.toggle('dark', theme === 'dark' && !isPrint)
  // A printed page is white paper (tokens.css), because the PDF's own margins are white.
  el.classList.toggle('print', isPrint)
}

interface LayoutState {
  sidebarOpen: boolean
  toggleSidebar: () => void
  /** The open sidebar's width in pixels. Remembered across restarts. */
  sidebarWidth: number
  /** Sets the width (kept within its limits) without saving it; a drag saves once, at its end. */
  setSidebarWidth: (width: number) => void
  /** Saves the current width. */
  commitSidebarWidth: () => void
  resetSidebarWidth: () => void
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
  sidebarWidth: loadSidebarWidth(),
  setSidebarWidth: (width) => set({ sidebarWidth: clampSidebarWidth(width) }),
  commitSidebarWidth: () => saveSidebarWidth(get().sidebarWidth),
  resetSidebarWidth: () => {
    saveSidebarWidth(SIDEBAR_DEFAULT_WIDTH)
    set({ sidebarWidth: SIDEBAR_DEFAULT_WIDTH })
  },
  theme: loadTheme(),
  toggleTheme: () => {
    const theme: Theme = get().theme === 'dark' ? 'light' : 'dark'
    saveTheme(theme)
    // Before the re-render, so anything that reads the page's mode while rendering sees the new one.
    applyTheme(theme, isPrintPath(window.location.hash))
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
