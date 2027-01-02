import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IpcChannels } from '../shared/api'

const mock = vi.hoisted(() => {
  const handlers = new Map<string, () => unknown>()
  const listeners = new Map<string, (arg: unknown) => void>()
  const send = vi.fn()
  return {
    handlers,
    listeners,
    send,
    app: { isPackaged: true },
    autoUpdater: {
      autoDownload: false,
      autoInstallOnAppQuit: false,
      on: vi.fn((name: string, listener: (arg: unknown) => void) => listeners.set(name, listener)),
      checkForUpdates: vi.fn(),
      quitAndInstall: vi.fn()
    }
  }
})

vi.mock('electron', () => ({
  app: mock.app,
  ipcMain: {
    handle: (channel: string, handler: () => unknown) => mock.handlers.set(channel, handler)
  },
  BrowserWindow: {
    getAllWindows: () => [{ isDestroyed: () => false, webContents: { send: mock.send } }]
  }
}))
vi.mock('electron-updater', () => ({ autoUpdater: mock.autoUpdater }))

const realPlatform = process.platform
const setPlatform = (platform: NodeJS.Platform): void => {
  Object.defineProperty(process, 'platform', { value: platform })
}

async function register(): Promise<void> {
  const { registerUpdater } = await import('./updater')
  registerUpdater()
}
const invoke = (channel: string): unknown => mock.handlers.get(channel)?.()

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  vi.clearAllMocks()
  mock.handlers.clear()
  mock.listeners.clear()
  mock.app.isPackaged = true
  mock.autoUpdater.checkForUpdates.mockResolvedValue(null)
  setPlatform('win32')
})

afterEach(() => {
  vi.useRealTimers()
  setPlatform(realPlatform)
})

describe('registerUpdater', () => {
  it.each([
    ['run from source', false, 'win32'],
    ['not on Windows', true, 'darwin']
  ] as const)('does not check when %s', async (_, isPackaged, platform) => {
    mock.app.isPackaged = isPackaged
    setPlatform(platform)
    await register()
    await invoke(IpcChannels.updateInstall)
    expect(mock.autoUpdater.checkForUpdates).not.toHaveBeenCalled()
    expect(mock.autoUpdater.quitAndInstall).not.toHaveBeenCalled()
    expect(invoke(IpcChannels.updateReady)).toBeNull()
  })

  it('checks at startup and again every 4 hours, even after a failure', async () => {
    mock.autoUpdater.checkForUpdates.mockRejectedValue(new Error('offline'))
    await register()
    expect(mock.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(4 * 60 * 60 * 1000)
    expect(mock.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(2)
  })

  it('tells the page once an update has downloaded, and installs it on request', async () => {
    await register()
    invoke(IpcChannels.updateInstall)
    expect(mock.autoUpdater.quitAndInstall).not.toHaveBeenCalled()

    mock.listeners.get('update-downloaded')?.({ version: '1.2.0' })
    expect(mock.send).toHaveBeenCalledWith(IpcChannels.updateDownloaded, '1.2.0')
    expect(invoke(IpcChannels.updateReady)).toBe('1.2.0')

    invoke(IpcChannels.updateInstall)
    expect(mock.autoUpdater.quitAndInstall).toHaveBeenCalledWith(true, true)
  })
})
