import { contextBridge, ipcRenderer } from 'electron'
import { IpcChannels, type Api } from '../shared/api'

const api: Api = {
  app: {
    getInfo: () => ipcRenderer.invoke(IpcChannels.appGetInfo)
  },
  vault: {
    getStatus: () => ipcRenderer.invoke(IpcChannels.vaultGetStatus),
    pickFolder: () => ipcRenderer.invoke(IpcChannels.vaultPickFolder),
    getTree: () => ipcRenderer.invoke(IpcChannels.vaultGetTree),
    getHome: () => ipcRenderer.invoke(IpcChannels.vaultGetHome),
    trash: (id) => ipcRenderer.invoke(IpcChannels.vaultTrash, id),
    restore: (id) => ipcRenderer.invoke(IpcChannels.vaultRestore, id),
    purge: (id) => ipcRenderer.invoke(IpcChannels.vaultPurge, id),
    listArchived: (filter) => ipcRenderer.invoke(IpcChannels.vaultListArchived, filter),
    create: (type, parentId) => ipcRenderer.invoke(IpcChannels.vaultCreate, type, parentId)
  }
}

contextBridge.exposeInMainWorld('api', api)
