import { useEffect } from 'react'
import { Outlet } from 'react-router-dom'
import { useVaultStore } from '../store/vaultStore'
import { Sidebar } from './Sidebar'

export function AppShell({ vaultPath }: { vaultPath: string }): React.JSX.Element {
  const refresh = useVaultStore((s) => s.refresh)

  useEffect(() => {
    refresh()
  }, [refresh])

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
