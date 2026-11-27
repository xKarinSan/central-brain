/** IPC contract shared by main, preload and renderer. Add new channels here first. */

export interface AppInfo {
  name: string
  version: string
  platform: NodeJS.Platform
}

export const IpcChannels = {
  appGetInfo: 'app:getInfo'
} as const

/** Shape of `window.api`, implemented in preload and handled in main. */
export interface Api {
  app: {
    getInfo(): Promise<AppInfo>
  }
}
