import './assets.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import { applyTheme, isPrintPath, loadTheme } from './store/layoutStore'

// Before the first paint, so the window never flashes the wrong mode. App keeps it in sync after.
applyTheme(loadTheme(), isPrintPath(window.location.hash))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>
)
