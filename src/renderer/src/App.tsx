import { Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { VaultGate } from './components/VaultGate'
import { ArchivedPage } from './pages/ArchivedPage'
import { HomePage } from './pages/HomePage'
import { ItemPage } from './pages/ItemPage'
import { NotePage } from './pages/NotePage'
import { PrintPage } from './pages/PrintPage'

export default function App(): React.JSX.Element {
  return (
    <VaultGate>
      {(vaultPath) => (
        <Routes>
          {/* the page a hidden window prints to PDF: no app chrome */}
          <Route path="print/:id" element={<PrintPage />} />
          <Route element={<AppShell vaultPath={vaultPath} />}>
            <Route index element={<HomePage />} />
            <Route path="note/:id" element={<NotePage />} />
            <Route path="diagram/:id" element={<ItemPage type="diagram" />} />
            <Route path="archived" element={<ArchivedPage />} />
            <Route path="*" element={<HomePage />} />
          </Route>
        </Routes>
      )}
    </VaultGate>
  )
}
