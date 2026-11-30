import { useEffect } from 'react'
import { Outlet } from 'react-router-dom'
import { isSidebarShortcut, useLayoutStore } from '../store/layoutStore'
import { useVaultStore } from '../store/vaultStore'
import { Sidebar } from './Sidebar'

export function AppShell({ vaultPath }: { vaultPath: string }): React.JSX.Element {
  const refresh = useVaultStore((s) => s.refresh)

  useEffect(() => {
    refresh()
  }, [refresh])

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
    <div className="flex h-full bg-white text-neutral-900">
      <Sidebar vaultPath={vaultPath} />
      <main className="min-w-0 flex-1 overflow-y-auto">
        <Outlet />
      </main>
    </div>
  )
}
