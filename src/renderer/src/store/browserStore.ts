import { create } from 'zustand'
import type { Clip } from '@shared/api'

/**
 * What one browser tab (plan 10) knows, in memory only: nothing here is saved, so no address, title
 * or history outlives the app. The page itself is the `<webview>` in BrowserHost; this is the part
 * the toolbar and the tab bar show.
 */
export interface BrowserTabState {
  /** The address being shown; empty for a new tab. */
  url: string
  title: string
  loading: boolean
  canGoBack: boolean
  canGoForward: boolean
  /** The page's webContents id, once it is ready; what capture asks main about. */
  guestId: number | null
  error: string
  /** The paste-in pad's last capture (the web sandbox only). */
  pad: { clip: Clip; html: string } | null
}

export const emptyBrowserTab = (): BrowserTabState => ({
  url: '',
  title: '',
  loading: false,
  canGoBack: false,
  canGoForward: false,
  guestId: null,
  error: '',
  pad: null
})

interface BrowserStore {
  tabs: Record<string, BrowserTabState>
  /** Makes the entry for a tab if it has none. */
  ensure: (id: string) => void
  patch: (id: string, changes: Partial<BrowserTabState>) => void
  /** Forgets every tab whose id is not in `keep` (its tab was closed). */
  prune: (keep: string[]) => void
}

export const useBrowserStore = create<BrowserStore>()((set) => ({
  tabs: {},
  ensure: (id) => set((s) => (s.tabs[id] ? s : { tabs: { ...s.tabs, [id]: emptyBrowserTab() } })),
  patch: (id, changes) =>
    set((s) => ({
      tabs: { ...s.tabs, [id]: { ...(s.tabs[id] ?? emptyBrowserTab()), ...changes } }
    })),
  prune: (keep) =>
    set((s) => {
      const ids = Object.keys(s.tabs)
      if (ids.every((id) => keep.includes(id))) return s
      return {
        tabs: Object.fromEntries(Object.entries(s.tabs).filter(([id]) => keep.includes(id)))
      }
    })
}))
