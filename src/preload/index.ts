import { contextBridge, ipcRenderer } from 'electron'
import { IpcChannels, type Api } from '../shared/api'

const api: Api = {
  app: {
    getInfo: () => ipcRenderer.invoke(IpcChannels.appGetInfo)
  }
}

contextBridge.exposeInMainWorld('api', api)
