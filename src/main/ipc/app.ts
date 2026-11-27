import { app, ipcMain } from 'electron'
import { IpcChannels, type AppInfo } from '../../shared/api'

export function registerAppIpc(): void {
  ipcMain.handle(IpcChannels.appGetInfo, (): AppInfo => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform
  }))
}
