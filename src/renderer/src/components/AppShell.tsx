import { useEffect } from 'react'
import { Outlet } from 'react-router-dom'
import { isSidebarShortcut, useLayoutStore } from '../store/layoutStore'
import { useVaultStore } from '../store/vaultStore'
import { isSearchShortcut } from '../lib/search'
import { isSandbox } from '../lib/sandbox'
import { McpHost } from '../mcp/McpHost'
import { BrowserHost } from '../browser/BrowserHost'
import { SCROLL_ID, useTabShortcuts, useTabSync } from '../hooks/useTabs'
import { SandboxBanner } from './SandboxBanner'
import { SearchDialog } from './SearchDialog'
import { Sidebar } from './Sidebar'
import { TabBar } from './TabBar'

export function AppShell({ vaultPath }: { vaultPath: string }): React.JSX.Element {
  const refresh = useVaultStore((s) => s.refresh)

  useEffect(() => {
    refresh()
  }, [refresh])

  useTabSync(vaultPath)
  useTabShortcuts()

  // Ctrl+\ (Cmd+\) folds the sidebar away and back, wherever the focus is.
  const toggleSidebar = useLayoutStore((s) => s.toggleSidebar)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!isSidebarShortcut(e)) return
      e.preventDefault()
      e.stopPropagation()
      toggleSidebar()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [toggleSidebar])

  // Ctrl+K or Ctrl+P (Cmd on a Mac) opens search. Listened for after the page had its turn (not
  // in the capture phase), so a Ctrl+K the note editor used for a link is skipped.
  const setSearchOpen = useLayoutStore((s) => s.setSearchOpen)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!isSearchShortcut(e)) return
      e.preventDefault()
      setSearchOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setSearchOpen])

  // A web page in a browser tab swallows keys, so the app's shortcuts come back from main and are
  // replayed here, where the tab and search shortcuts listen.
  useEffect(
    () =>
      window.api.browser.onShortcut((shortcut) => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { ...shortcut, bubbles: true, cancelable: true })
        )
      }),
    []
  )

  // Files changed outside the app: reload the tree. (When the vault itself goes away, VaultGate
  // takes over, so 'unavailable' is not handled here.)
  useEffect(
    () =>
      window.api.vault.onChanged((change) => {
        if (change === 'changed') void refresh().catch(() => {})
      }),
    [refresh]
  )

  return (
    <div className="flex h-full flex-col bg-white text-neutral-900">
      {isSandbox && <SandboxBanner />}
      <div className="flex min-h-0 flex-1">
        <Sidebar vaultPath={vaultPath} />
        <div className="flex min-w-0 flex-1 flex-col">
          <TabBar />
          <div className="relative min-h-0 min-w-0 flex-1">
            <main id={SCROLL_ID} className="absolute inset-0 overflow-y-auto">
              <Outlet />
            </main>
            {/* the browser tabs' pages stay mounted here while another tab is shown (plan 10) */}
            {!isSandbox && <BrowserHost />}
          </div>
        </div>
      </div>
      <SearchDialog />
      {!isSandbox && <McpHost />}
    </div>
  )
}
