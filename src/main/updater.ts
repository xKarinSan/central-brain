import { app, BrowserWindow, ipcMain } from 'electron'
import { autoUpdater } from 'electron-updater'
import { IpcChannels } from '../shared/api'

const CHECK_EVERY_MS = 4 * 60 * 60 * 1000

/**
 * Auto-update of the installed Windows app from the repo's GitHub Releases (plan 15). A newer
 * version downloads in the background. The page then offers a restart; if that is ignored, it is
 * installed when the app is next closed.
 */
export function registerUpdater(): void {
  let downloaded: string | null = null

  // Registered everywhere, so the page can always ask. Without an update they do nothing.
  ipcMain.handle(IpcChannels.updateReady, () => downloaded)
  ipcMain.handle(IpcChannels.updateInstall, () => {
    // Silent, then open the app again.
    if (downloaded) autoUpdater.quitAndInstall(true, true)
  })

  // Only an installed copy can replace itself, and only Windows builds are released.
  if (!app.isPackaged || process.platform !== 'win32') return

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  // Being offline is normal for a local app, so a failure is logged and never shown.
  autoUpdater.on('error', (error) => console.warn('Update failed:', error.message))
  autoUpdater.on('update-downloaded', ({ version }) => {
    downloaded = version
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) window.webContents.send(IpcChannels.updateDownloaded, version)
    }
  })

  const check = (): void => {
    // The 'error' event above reports it; this only keeps the rejection from going unhandled.
    void autoUpdater.checkForUpdates().catch(() => {})
  }
  check()
  setInterval(check, CHECK_EVERY_MS)
}
