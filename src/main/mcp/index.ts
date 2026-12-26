import { randomBytes } from 'crypto'
import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { IpcChannels } from '../../shared/api'
import type { McpStatus } from '../../shared/mcp'
import { saveDiagramExport, saveNoteExport, saveProjectExport } from '../ipc/export'
import { getMcpServices, notifyRenderers, settingsFile } from '../ipc/vault'
import { loadSettings, updateSettings, type McpSettings } from '../services/settings'
import { Bridge } from './bridge'
import { renderInWindow } from './render'
import { startMcpServer, type RunningServer } from './server'
import type { ToolDeps } from './tools'

const DEFAULT_PORT = 41714

let mainWindow: BrowserWindow | null = null
let server: RunningServer | null = null
let failure = ''

const alive = (): BrowserWindow | null =>
  mainWindow && !mainWindow.isDestroyed() ? mainWindow : null

const bridge = new Bridge((event) => {
  const window = alive()
  if (!window) return false
  window.webContents.send(IpcChannels.mcpEvent, event)
  // A question has to be seen: flash the taskbar when the app is in the background.
  if (event.type === 'confirm' && !window.isFocused()) {
    if (window.isMinimized()) window.restore()
    window.flashFrame(true)
    window.once('focus', () => window.flashFrame(false))
  }
  return true
})

/** The window that shows confirmations and holds open notes. */
export function setMcpWindow(window: BrowserWindow): void {
  mainWindow = window
  window.webContents.on('did-start-loading', () => bridge.dropAll())
  window.on('closed', () => bridge.dropAll())
}

const deps: ToolDeps = {
  services: getMcpServices,
  bridge,
  changed: () => notifyRenderers('changed'),
  convert: (mermaid) => renderInWindow('mermaid', mermaid),
  async exportItem(services, id, format, includeChildren) {
    const window = alive()
    const type = services.vault.getIndex()[id].type
    if (type === 'note')
      return saveNoteExport(services, id, format as 'md' | 'pdf' | 'pdf-zip', window)
    if (type === 'project') return saveProjectExport(services, id, includeChildren, window)
    let image: Uint8Array | undefined
    if (format === 'png' || format === 'jpeg') {
      const { json } = await services.diagrams.read(id)
      image = Buffer.from(await renderInWindow<string>('image', json, format), 'base64')
    }
    return saveDiagramExport(services, id, format as 'excalidraw' | 'png' | 'jpeg', image, window)
  }
}

async function config(): Promise<McpSettings> {
  const { mcp } = await loadSettings(settingsFile())
  return {
    enabled: mcp?.enabled === true,
    port: mcp?.port ?? DEFAULT_PORT,
    token: mcp?.token ?? ''
  }
}

const newToken = (): string => randomBytes(32).toString('base64url')

/** Stops the server, then starts it again when the settings have it on. */
async function apply(): Promise<McpStatus> {
  server?.close()
  server = null
  failure = ''
  const settings = await config()
  if (settings.enabled && settings.token) {
    try {
      server = await startMcpServer({ ...settings, version: app.getVersion(), deps })
    } catch (error) {
      failure =
        (error as NodeJS.ErrnoException).code === 'EADDRINUSE'
          ? `Port ${settings.port} is in use by another program.`
          : 'The server could not start.'
    }
  }
  return status()
}

async function status(): Promise<McpStatus> {
  const settings = await config()
  return {
    enabled: settings.enabled,
    running: server !== null,
    url: `http://127.0.0.1:${settings.port}/mcp`,
    token: settings.token,
    error: failure
  }
}

/** Settings changes run one after the other, so two quick clicks cannot start two servers. */
let queue: Promise<unknown> = Promise.resolve()
function change(patch: (current: McpSettings) => McpSettings): Promise<McpStatus> {
  const run = queue.then(async () => {
    await updateSettings(settingsFile(), { mcp: patch(await config()) })
    return apply()
  })
  queue = run.catch(() => undefined)
  return run
}

export async function registerMcp(): Promise<void> {
  // Only the app's own window may see the token or answer a confirmation.
  const own = (event: IpcMainInvokeEvent): void => {
    if (event.sender !== alive()?.webContents) throw new Error('Not allowed')
  }
  ipcMain.handle(IpcChannels.mcpStatus, (event) => {
    own(event)
    return status()
  })
  ipcMain.handle(IpcChannels.mcpSetEnabled, (event, enabled: unknown) => {
    own(event)
    return change((c) => ({ ...c, enabled: enabled === true, token: c.token || newToken() }))
  })
  ipcMain.handle(IpcChannels.mcpNewToken, (event) => {
    own(event)
    return change((c) => ({ ...c, token: newToken() }))
  })
  ipcMain.handle(IpcChannels.mcpReply, (event, requestId: unknown, ok: unknown) => {
    own(event)
    if (typeof requestId === 'string') bridge.reply(requestId, ok === true)
  })
  await apply()
}
