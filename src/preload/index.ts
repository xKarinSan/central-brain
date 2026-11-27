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
    create: (type, parentId) => ipcRenderer.invoke(IpcChannels.vaultCreate, type, parentId)
  }
}

contextBridge.exposeInMainWorld('api', api)
