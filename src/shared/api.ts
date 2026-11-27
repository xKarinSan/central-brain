/** IPC contract shared by main, preload and renderer. Add new channels here first. */

export interface AppInfo {
  name: string
  version: string
  platform: NodeJS.Platform
}

export type ItemType = 'note' | 'diagram'

/** One entry of `.central-brain/index.json`. */
export interface IndexEntry {
  type: ItemType
  title: string
  parent: string | null
  deleted: boolean
  /** ISO timestamp. Always set when `deleted` is true. */
  deletedAt?: string
  /** ISO timestamp. */
  lastUpdatedAt?: string
}

export type VaultIndex = Record<string, IndexEntry>

export interface NoteNode {
  id: string
  title: string
  children: NoteNode[]
}

export interface DiagramItem {
  id: string
  title: string
}

export interface VaultTree {
  notes: NoteNode[]
  diagrams: DiagramItem[]
  archivedCount: number
}

export type VaultStatus =
  | { state: 'needs-vault' }
  /** Saved vault path is missing or unreadable: show the re-pick screen. */
  | { state: 'unavailable'; path: string }
  | { state: 'ready'; path: string }

export const IpcChannels = {
  appGetInfo: 'app:getInfo',
  vaultGetStatus: 'vault:getStatus',
  vaultPickFolder: 'vault:pickFolder',
  vaultGetTree: 'vault:getTree',
  vaultCreate: 'vault:create'
} as const

/** Shape of `window.api`, implemented in preload and handled in main. */
export interface Api {
  app: {
    getInfo(): Promise<AppInfo>
  }
  vault: {
    getStatus(): Promise<VaultStatus>
    /** Opens the native folder picker. Resolves with the new status (unchanged if cancelled). */
    pickFolder(): Promise<VaultStatus>
    getTree(): Promise<VaultTree>
    /** Creates an untitled note (optionally a child of `parentId`) or diagram. Resolves with the new id. */
    create(type: ItemType, parentId?: string): Promise<string>
  }
}
