import { useEffect } from 'react'
import { Outlet } from 'react-router-dom'
import { useVaultStore } from '../store/vaultStore'
import { Sidebar } from './Sidebar'

export function AppShell({ vaultPath }: { vaultPath: string }): React.JSX.Element {
  const refresh = useVaultStore((s) => s.refresh)

  useEffect(() => {
    refresh()
  }, [refresh])

  return (
    <div className="flex h-full bg-white text-neutral-900">
      <Sidebar vaultPath={vaultPath} />
      <main className="min-w-0 flex-1 overflow-y-auto">
        <Outlet />
      </main>
    </div>
  )
}
