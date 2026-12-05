/**
 * Start-up of the web sandbox: open the browser storage, seed it on the first visit, put the real
 * services behind `window.api`, then load the app's own renderer, which runs unchanged.
 */
import type { AppInfo } from '../shared/api'
import { setSandboxControls } from '../renderer/src/lib/sandbox'
import { createSandbox } from './api'
import { downloadFile } from './download'
import { createMemoryBackend, openIdbBackend, type FsBackend } from './idb'
import { installImageResolver } from './images'
import { printNote, printProject } from './printNote'
import { seedVault } from './seed'
import { startTabSync } from './tabs'

function platform(): AppInfo['platform'] {
  const ua = navigator.userAgent
  return /Mac/i.test(ua) ? 'darwin' : /Win/i.test(ua) ? 'win32' : 'linux'
}

/** IndexedDB, or memory only when the browser blocks it (some private windows). */
async function openStorage(): Promise<{ backend: FsBackend; storage: 'browser' | 'memory' }> {
  try {
    const backend = await openIdbBackend()
    // Ask the browser not to clear the vault when it is short of space. It may say no.
    void navigator.storage?.persist?.().catch(() => {})
    return { backend, storage: 'browser' }
  } catch {
    return { backend: createMemoryBackend(), storage: 'memory' }
  }
}

async function boot(): Promise<void> {
  const { backend, storage } = await openStorage()
  const sandbox = await createSandbox({
    backend,
    seed: seedVault,
    hooks: {
      download: downloadFile,
      printNote,
      printProject,
      info: { name: 'Central Brain', version: __APP_VERSION__, platform: platform() }
    }
  })
  window.api = sandbox.api
  installImageResolver(sandbox)
  setSandboxControls({
    storage,
    version: __APP_VERSION__,
    commit: __COMMIT__,
    reset: async () => {
      await sandbox.reset()
      location.reload()
    }
  })
  // The hidden frame that makes a PDF reads the vault but is not a place to edit it.
  if (!location.hash.startsWith('#/print/') && storage === 'browser') startTabSync(sandbox)
  await import('../renderer/src/main')
}

boot().catch((err: unknown) => {
  const root = document.getElementById('root')
  if (!root) return
  const box = document.createElement('div')
  box.style.cssText =
    'font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1rem'
  const title = document.createElement('h1')
  title.textContent = 'Central Brain could not start in this browser'
  const detail = document.createElement('p')
  detail.textContent = err instanceof Error ? err.message : String(err)
  const hint = document.createElement('p')
  hint.textContent =
    'Try a current version of Chrome, Edge, Firefox or Safari, and check that site data is allowed for this page.'
  box.append(title, detail, hint)
  root.replaceChildren(box)
})
