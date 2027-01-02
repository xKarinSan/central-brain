import { app, shell, BrowserWindow, Menu } from 'electron'
import { join } from 'path'
import { electronApp, optimizer } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { registerAppIpc } from './ipc/app'
import { registerAssetProtocol, registerAssetScheme } from './ipc/assets'
import { installBrowserGuard, registerBrowserIpc } from './ipc/browser'
import { registerClipIpc } from './ipc/clip'
import { registerExportIpc } from './ipc/export'
import { registerVideoIpc } from './ipc/video'
import { hasPendingWrites, writesSettled } from './pendingWrites'
import { registerUpdater } from './updater'
import { registerMcp, setMcpWindow } from './mcp'
import {
  closeVault,
  getClipService,
  getNoteService,
  getOpenVault,
  initVault,
  registerVaultIpc
} from './ipc/vault'
import { appWebPreferences, loadRenderer } from './window'

// Pin the data folder name so dev and packaged builds share one vault:
// %APPDATA%\Central Brain on Windows, ~/Library/Application Support/Central Brain on macOS,
// ~/.config/Central Brain on Linux.
// CENTRAL_BRAIN_USER_DATA overrides it, so automated runs never touch the real vault.
app.setPath(
  'userData',
  process.env['CENTRAL_BRAIN_USER_DATA'] ?? join(app.getPath('appData'), 'Central Brain')
)

registerAssetScheme() // before the app is ready
installBrowserGuard() // hardens the web pages of browser tabs (plan 10)

/**
 * The app menu, without the default "Close window" item: its Ctrl/Cmd+W would close the window,
 * and that shortcut closes a tab (handled by the page). The roles keep copy and paste, undo,
 * zoom and the Mac app menu working.
 */
function installMenu(): void {
  const isMac = process.platform === 'darwin'
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(isMac ? [{ role: 'appMenu' as const }] : []),
      { role: 'editMenu' as const },
      { role: 'viewMenu' as const },
      { label: 'Window', submenu: [{ role: 'minimize' as const }, { role: 'zoom' as const }] }
    ])
  )
}

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 500,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    // The window and taskbar icon on Windows and Linux. macOS takes it from the Dock (below).
    ...(process.platform === 'darwin' ? {} : { icon }),
    // The main window alone may hold <webview>s: the browser tabs' pages (plan 10).
    webPreferences: { ...appWebPreferences(), webviewTag: true }
  })

  setMcpWindow(mainWindow)
  mainWindow.on('ready-to-show', () => mainWindow.show())

  mainWindow.webContents.setWindowOpenHandler((details) => {
    // Only web and mail links leave the app; anything else (file:, custom schemes) is ignored.
    if (/^(https?:|mailto:)/i.test(details.url)) void shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // A link must never navigate the app window itself (Excalidraw opens local links in place).
  // Same-document changes such as the router's hash do not fire this event.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const strip = (u: string): string => u.split('#')[0]
    if (strip(url) !== strip(mainWindow.webContents.getURL())) event.preventDefault()
  })

  void loadRenderer(mainWindow)
}

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.centralbrain.app')
  // Run from source, the Dock would show Electron's icon; a packaged build uses build/icon.icns.
  if (process.platform === 'darwin' && !app.isPackaged) app.dock?.setIcon(icon)

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  installMenu()
  registerAppIpc()
  registerVaultIpc()
  registerAssetProtocol(getNoteService)
  registerExportIpc(getOpenVault)
  registerVideoIpc()
  registerClipIpc(getClipService)
  registerBrowserIpc(getClipService)
  await initVault()
  createWindow()
  registerUpdater()
  await registerMcp()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Not 'before-quit': when the app quits itself (to install an update) that fires while the window is
// still open, and the page saves pending edits as the window closes. 'will-quit' comes after, and
// quitting waits there until those saves are on disk.
app.on('will-quit', (event) => {
  if (hasPendingWrites()) {
    event.preventDefault()
    void writesSettled().then(() => app.quit())
    return
  }
  void closeVault()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
