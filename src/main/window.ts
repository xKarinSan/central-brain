import type { BrowserWindowConstructorOptions } from 'electron'
import { BrowserWindow } from 'electron'
import { is } from '@electron-toolkit/utils'
import { join } from 'path'

/** Every window of the app gets the same locked-down web preferences and the typed preload. */
export function appWebPreferences(): NonNullable<
  BrowserWindowConstructorOptions['webPreferences']
> {
  return {
    preload: join(__dirname, '../preload/index.js'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true
  }
}

/** Loads the renderer into a window, optionally at a route such as `/print/<id>`. */
export function loadRenderer(window: BrowserWindow, route = ''): Promise<void> {
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    return window.loadURL(process.env['ELECTRON_RENDERER_URL'] + (route ? `#${route}` : ''))
  }
  return window.loadFile(join(__dirname, '../renderer/index.html'), route ? { hash: route } : {})
}
