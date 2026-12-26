import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { VaultGate } from './components/VaultGate'
import { CapturePad } from './browser/CapturePad'
import { ArchivedPage } from './pages/ArchivedPage'
import { HomePage } from './pages/HomePage'
import { NotePage } from './pages/NotePage'
import { PrintPage } from './pages/PrintPage'
import { PrintProjectPage } from './pages/PrintProjectPage'
import { ProjectPage } from './pages/ProjectPage'
import { isSandbox } from './lib/sandbox'
import { applyTheme, isPrintPath, useLayoutStore } from './store/layoutStore'

// Excalidraw is large, so it is only loaded when a diagram is opened.
const DiagramPage = lazy(() =>
  import('./pages/DiagramPage').then((m) => ({ default: m.DiagramPage }))
)

const McpRenderPage = lazy(() =>
  import('./pages/McpRenderPage').then((m) => ({ default: m.McpRenderPage }))
)

export default function App(): React.JSX.Element {
  const theme = useLayoutStore((s) => s.theme)
  const isPrint = isPrintPath(useLocation().pathname)
  useEffect(() => applyTheme(theme, isPrint), [theme, isPrint])

  return (
    <VaultGate>
      {(vaultPath) => (
        <Routes>
          {/* a hidden window draws diagrams here for the MCP server */}
          <Route
            path="mcp-render"
            element={
              <Suspense fallback={null}>
                <McpRenderPage />
              </Suspense>
            }
          />
          {/* the page a hidden window prints to PDF: no app chrome */}
          <Route path="print/:id" element={<PrintPage />} />
          <Route path="print-project/:id/:scope" element={<PrintProjectPage />} />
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
            {/* the web version has a paste-in pad; the desktop app's pages live in BrowserHost */}
            <Route path="browser/:id" element={isSandbox ? <CapturePad /> : null} />
            <Route path="archived" element={<ArchivedPage />} />
            <Route path="*" element={<HomePage />} />
          </Route>
        </Routes>
      )}
    </VaultGate>
  )
}
