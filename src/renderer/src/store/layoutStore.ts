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

interface LayoutState {
  sidebarOpen: boolean
  toggleSidebar: () => void
}

/** Layout choices that outlive a restart. They are about this window, not the vault. */
export const useLayoutStore = create<LayoutState>()((set, get) => ({
  sidebarOpen: loadSidebarOpen(),
  toggleSidebar: () => {
    const open = !get().sidebarOpen
    saveSidebarOpen(open)
    set({ sidebarOpen: open })
  }
}))

/** True for the sidebar shortcut: Ctrl+\ (Cmd+\ on a Mac), as in Notion. */
export function isSidebarShortcut(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>
): boolean {
  return e.key === '\\' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey
}
