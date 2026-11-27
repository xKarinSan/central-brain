import { app, shell, BrowserWindow } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { registerAppIpc } from './ipc/app'
import { registerAssetProtocol, registerAssetScheme } from './ipc/assets'
import { closeVault, getNoteService, initVault, registerVaultIpc } from './ipc/vault'

// Pin the data folder name so dev and packaged builds share one vault:
// %APPDATA%\Central Brain on Windows, ~/Library/Application Support/Central Brain on macOS,
// ~/.config/Central Brain on Linux.
// CENTRAL_BRAIN_USER_DATA overrides it, so automated runs never touch the real vault.
app.setPath(
  'userData',
  process.env['CENTRAL_BRAIN_USER_DATA'] ?? join(app.getPath('appData'), 'Central Brain')
)

registerAssetScheme() // before the app is ready

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow.show())

  mainWindow.webContents.setWindowOpenHandler((details) => {
    // Only web and mail links leave the app; anything else (file:, custom schemes) is ignored.
    if (/^(https?:|mailto:)/i.test(details.url)) void shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.centralbrain.app')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  registerAppIpc()
  registerVaultIpc()
  registerAssetProtocol(getNoteService)
  await initVault()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  void closeVault()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
