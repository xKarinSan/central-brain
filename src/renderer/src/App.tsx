import { useCallback, useEffect, useState } from 'react'
import { Route, Routes } from 'react-router-dom'
import type { VaultTree } from '@shared/api'
import { VaultGate } from './components/VaultGate'

function Placeholder({ vaultPath }: { vaultPath: string }): React.JSX.Element {
  const [tree, setTree] = useState<VaultTree | null>(null)
  const refresh = useCallback(() => window.api.vault.getTree().then(setTree), [])
  useEffect(() => {
    refresh()
  }, [refresh])
  return (
    <main className="flex h-full flex-col items-center justify-center gap-2 text-neutral-700">
      <div>Local vault · {vaultPath}</div>
      {tree && (
        <div className="text-sm text-neutral-500">
          {tree.notes.length} top-level notes, {tree.diagrams.length} diagrams, {tree.archivedCount}{' '}
          archived
        </div>
      )}
    </main>
  )
}

export default function App(): React.JSX.Element {
  return (
    <VaultGate>
      {(vaultPath) => (
        <Routes>
          <Route path="/" element={<Placeholder vaultPath={vaultPath} />} />
        </Routes>
      )}
    </VaultGate>
  )
}
