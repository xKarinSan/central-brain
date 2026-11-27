import { useCallback, useEffect, useState } from 'react'
import type { VaultStatus } from '@shared/api'

interface Props {
  children: (vaultPath: string) => React.ReactNode
}

/** Renders children only once a usable vault is open; otherwise shows the pick / re-pick screen. */
export function VaultGate({ children }: Props): React.JSX.Element {
  const [status, setStatus] = useState<VaultStatus | null>(null)

  useEffect(() => {
    window.api.vault.getStatus().then(setStatus)
  }, [])

  const pick = useCallback(async () => {
    setStatus(await window.api.vault.pickFolder())
  }, [])

  if (!status) return <div className="h-full" />
  if (status.state === 'ready') return <>{children(status.path)}</>

  const unavailable = status.state === 'unavailable'
  return (
    <main className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-2xl font-semibold">
        {unavailable ? 'Vault folder not found' : 'Choose your vault'}
      </h1>
      <p className="max-w-md text-neutral-600">
        {unavailable
          ? `Central Brain can't read "${status.path}". Pick the folder again, or choose a different one.`
          : 'Your notes and diagrams are stored as plain files in a folder on this computer. Pick or create one to get started.'}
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
