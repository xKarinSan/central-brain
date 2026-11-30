import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { VaultGate } from './components/VaultGate'
import { ArchivedPage } from './pages/ArchivedPage'
import { HomePage } from './pages/HomePage'
import { NotePage } from './pages/NotePage'
import { PrintPage } from './pages/PrintPage'
import { ProjectPage } from './pages/ProjectPage'

// Excalidraw is large, so it is only loaded when a diagram is opened.
const DiagramPage = lazy(() =>
  import('./pages/DiagramPage').then((m) => ({ default: m.DiagramPage }))
)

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
            <Route
              path="diagram/:id"
              element={
                <Suspense fallback={<div />}>
                  <DiagramPage />
                </Suspense>
              }
            />
            <Route path="project/:id" element={<ProjectPage />} />
            <Route path="archived" element={<ArchivedPage />} />
            <Route path="*" element={<HomePage />} />
          </Route>
        </Routes>
      )}
    </VaultGate>
  )
}
