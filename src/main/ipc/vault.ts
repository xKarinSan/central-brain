import { app, dialog, ipcMain } from 'electron'
import { join } from 'path'
import { IpcChannels, type VaultStatus, type VaultTree } from '../../shared/api'
import { loadSettings, saveSettings } from '../services/settings'
import { VaultService } from '../services/VaultService'

let vault: VaultService | null = null
let status: VaultStatus = { state: 'needs-vault' }

const settingsFile = (): string => join(app.getPath('userData'), 'settings.json')

async function open(path: string): Promise<VaultStatus> {
  if (!(await VaultService.isUsable(path))) {
    vault = null
    return { state: 'unavailable', path }
  }
  const next = new VaultService(path)
  await next.init()
  vault = next
  return { state: 'ready', path }
}

/** Opens the vault saved in settings, if any. Call once before the window loads. */
export async function initVault(): Promise<void> {
  const { vaultPath } = await loadSettings(settingsFile())
  status = vaultPath ? await open(vaultPath) : { state: 'needs-vault' }
}

export function registerVaultIpc(): void {
  ipcMain.handle(IpcChannels.vaultGetStatus, (): VaultStatus => status)

  ipcMain.handle(IpcChannels.vaultPickFolder, async (): Promise<VaultStatus> => {
    const result = await dialog.showOpenDialog({
      title: 'Choose your vault folder',
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || result.filePaths.length === 0) return status
    const path = result.filePaths[0]
    status = await open(path)
    if (status.state === 'ready') await saveSettings(settingsFile(), { vaultPath: path })
    return status
  })

  ipcMain.handle(
    IpcChannels.vaultCreate,
    (_event, type: unknown, parentId: unknown): Promise<string> => {
      if (!vault) throw new Error('No vault is open')
      if (type !== 'note' && type !== 'diagram')
        throw new Error(`Invalid item type: ${String(type)}`)
      if (parentId !== undefined && typeof parentId !== 'string')
        throw new Error('Invalid parent id')
      return vault.createItem(type, parentId)
    }
  )

  ipcMain.handle(IpcChannels.vaultGetTree, (): VaultTree => {
    if (!vault) throw new Error('No vault is open')
    return vault.getTree()
  })
}
