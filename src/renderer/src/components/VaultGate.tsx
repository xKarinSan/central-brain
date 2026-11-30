import { useCallback, useEffect, useState } from 'react'
import type { VaultStatus } from '@shared/api'
import { AppLogo } from './Icons'

interface Props {
  children: (vaultPath: string) => React.ReactNode
}

/**
 * Renders children once the vault is open. The vault lives in the app's data folder by default,
 * so this screen only appears when the vault folder is missing or unreadable.
 */
export function VaultGate({ children }: Props): React.JSX.Element {
  const [status, setStatus] = useState<VaultStatus | null>(null)

  useEffect(() => {
    window.api.vault.getStatus().then(setStatus)
    // The vault folder can disappear while the app is open: show the re-pick screen when it does.
    return window.api.vault.onChanged((change) => {
      if (change === 'unavailable') void window.api.vault.getStatus().then(setStatus)
    })
  }, [])

  const pick = useCallback(async () => {
    setStatus(await window.api.vault.pickFolder())
  }, [])

  if (!status) return <div className="h-full" />
  if (status.state === 'ready') return <>{children(status.path)}</>

  return (
    <main className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
      <AppLogo size={48} />
      <h1 className="text-2xl font-semibold">Vault folder not found</h1>
      <p className="max-w-md text-neutral-600">
        {`Central Brain can't read "${status.path}". Pick the folder again, or choose a different one.`}
      </p>
      <button
        type="button"
        onClick={pick}
        className="rounded-md bg-neutral-900 px-4 py-2 text-white hover:bg-neutral-700"
      >
        Choose folder
      </button>
    </main>
  )
}
