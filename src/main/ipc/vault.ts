import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { mkdir } from 'fs/promises'
import { join } from 'path'
import {
  IpcChannels,
  MAX_SEARCH_QUERY,
  type SearchResults,
  type ArchivedFilter,
  type ArchivedItem,
  type HomeData,
  type LinkPreview,
  type VaultStatus,
  type VaultTree
} from '../../shared/api'
import { loadSettings, updateSettings } from '../services/settings'
import { trackWrite } from '../pendingWrites'
import type { McpServices } from '../mcp/tools'
import { BookmarkService, MAX_BOOKMARKS } from '../services/BookmarkService'
import { ClipService } from '../services/ClipService'
import { DiagramService } from '../services/DiagramService'
import { LinkPreviewService } from '../services/LinkPreviewService'
import { NoteService } from '../services/NoteService'
import { ProjectService } from '../services/ProjectService'
import { SearchService } from '../services/SearchService'
import { TrashService } from '../services/TrashService'
import { VaultOperations } from '../services/VaultOperations'
import { VaultService } from '../services/VaultService'
import { VaultWatcher, type VaultChange } from '../services/VaultWatcher'

let vault: VaultService | null = null
let trash: TrashService | null = null
let notes: NoteService | null = null
let diagrams: DiagramService | null = null
let projects: ProjectService | null = null
let operations: VaultOperations | null = null
let links: LinkPreviewService | null = null
let bookmarks: BookmarkService | null = null
let searcher: SearchService | null = null
let watcher: VaultWatcher | null = null
let clips: ClipService | null = null
/** The open vault's clip service (plan 10), for the browser and clip IPC. */
export const getClipService = (): ClipService | null => clips
/** The open vault's note service, for the image protocol. */
export const getNoteService = (): NoteService | null => notes

/** The open vault and its note service, or null when no vault is open. */
export const getOpenVault = (): {
  vault: VaultService
  notes: NoteService
  diagrams: DiagramService
} | null => (vault && notes && diagrams ? { vault, notes, diagrams } : null)

/** The open vault's services for the MCP server (plan 13), or null when no vault is open. */
export const getMcpServices = (): McpServices | null =>
  vault && notes && diagrams && projects && trash && operations && searcher
    ? { vault, notes, diagrams, projects, trash, operations, searcher }
    : null

let status: VaultStatus = { state: 'unavailable', path: '' }

export const settingsFile = (): string => join(app.getPath('userData'), 'settings.json')
/** Default vault: <userData>/vault, e.g. C:\Users\<name>\AppData\Roaming\Central Brain\vault. */
const defaultVaultPath = (): string => join(app.getPath('userData'), 'vault')

export function notifyRenderers(change: VaultChange): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(IpcChannels.vaultChanged, change)
  }
}

/** Stops watching and forgets the open vault. */
export async function closeVault(): Promise<void> {
  const old = watcher
  watcher = null
  vault = null
  trash = null
  notes = null
  diagrams = null
  projects = null
  operations = null
  bookmarks = null
  searcher = null
  clips = null
  await links?.flush()
  links = null
  await old?.stop()
}

function onVaultChange(change: VaultChange, path: string): void {
  if (change === 'unavailable') {
    // The folder was deleted or became unreadable while the app was running.
    status = { state: 'unavailable', path }
    void closeVault()
  }
  notifyRenderers(change)
}

async function open(path: string): Promise<VaultStatus> {
  await closeVault()
  if (!(await VaultService.isUsable(path))) return { state: 'unavailable', path }
  const next = new VaultService(path)
  await next.init()
  vault = next
  trash = new TrashService(next)
  notes = new NoteService(next)
  diagrams = new DiagramService(next)
  projects = new ProjectService(next)
  operations = new VaultOperations(next)
  bookmarks = new BookmarkService(next)
  searcher = new SearchService(next)
  clips = new ClipService(next, notes)
  links = new LinkPreviewService({
    cacheFile: join(path, '.central-brain', 'link-previews.json')
  })
  watcher = new VaultWatcher(next, (change) => onVaultChange(change, path))
  await watcher.start()
  return { state: 'ready', path }
}

/**
 * Opens the vault before the window loads. Uses the default folder inside the app's data folder,
 * created on first run, unless the user re-picked another folder (saved in settings).
 */
export async function initVault(): Promise<void> {
  const { vaultPath } = await loadSettings(settingsFile())
  if (vaultPath) {
    status = await open(vaultPath)
    return
  }
  const path = defaultVaultPath()
  try {
    await mkdir(path, { recursive: true })
  } catch {
    // open() reports the folder as unavailable
  }
  status = await open(path)
}

function requireTrash(): TrashService {
  if (!trash) throw new Error('No vault is open')
  return trash
}

function requireId(id: unknown): string {
  if (typeof id !== 'string' || id.length === 0) throw new Error('Invalid item id')
  return id
}

function requireNotes(): NoteService {
  if (!notes) throw new Error('No vault is open')
  return notes
}

function requireBookmarks(): BookmarkService {
  if (!bookmarks) throw new Error('No vault is open')
  return bookmarks
}

function requireDiagrams(): DiagramService {
  if (!diagrams) throw new Error('No vault is open')
  return diagrams
}

function requireOperations(): VaultOperations {
  if (!operations) throw new Error('No vault is open')
  return operations
}

function requireProjects(): ProjectService {
  if (!projects) throw new Error('No vault is open')
  return projects
}

const FILTERS: ArchivedFilter[] = ['all', 'notes', 'diagrams']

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
    if (status.state === 'ready') await updateSettings(settingsFile(), { vaultPath: path })
    return status
  })

  ipcMain.handle(
    IpcChannels.vaultCreate,
    (_event, type: unknown, parentId: unknown): Promise<string> => {
      if (!vault) throw new Error('No vault is open')
      if (type !== 'note' && type !== 'diagram' && type !== 'project')
        throw new Error(`Invalid item type: ${String(type)}`)
      if (parentId !== undefined && typeof parentId !== 'string')
        throw new Error('Invalid parent id')
      return vault.createItem(type, parentId)
    }
  )

  ipcMain.handle(IpcChannels.vaultGetHome, (): HomeData => {
    if (!vault) throw new Error('No vault is open')
    return vault.getHome()
  })

  ipcMain.handle(IpcChannels.vaultTrash, (_event, id: unknown): Promise<void> =>
    requireTrash().trash(requireId(id))
  )
  ipcMain.handle(IpcChannels.vaultRestore, (_event, id: unknown): Promise<void> =>
    requireTrash().restore(requireId(id))
  )
  ipcMain.handle(IpcChannels.vaultPurge, (_event, id: unknown): Promise<void> =>
    requireTrash().purge(requireId(id))
  )
  ipcMain.handle(IpcChannels.vaultMove, (_event, id: unknown, parentId: unknown): Promise<void> => {
    if (parentId !== null && (typeof parentId !== 'string' || parentId.length === 0))
      throw new Error('Invalid parent id')
    return requireOperations().move(requireId(id), parentId as string | null)
  })
  ipcMain.handle(IpcChannels.vaultDuplicate, (_event, id: unknown): Promise<string> =>
    requireOperations().duplicate(requireId(id))
  )
  ipcMain.handle(IpcChannels.vaultListArchived, (_event, filter: unknown): ArchivedItem[] => {
    if (!FILTERS.includes(filter as ArchivedFilter)) throw new Error('Invalid archive filter')
    return requireTrash().listArchived(filter as ArchivedFilter)
  })
  ipcMain.handle(IpcChannels.vaultSearch, (_event, query: unknown): Promise<SearchResults> => {
    if (typeof query !== 'string' || query.length > MAX_SEARCH_QUERY)
      throw new Error('Invalid search query')
    if (!searcher) throw new Error('No vault is open')
    return searcher.search(query)
  })

  ipcMain.handle(IpcChannels.noteRead, (_event, id: unknown) => requireNotes().read(requireId(id)))
  ipcMain.handle(IpcChannels.noteSave, (_event, id: unknown, markdown: unknown, title: unknown) => {
    if (typeof markdown !== 'string') throw new Error('Invalid note content')
    if (title !== undefined && typeof title !== 'string') throw new Error('Invalid title')
    return trackWrite(requireNotes().save(requireId(id), markdown, title))
  })

  ipcMain.handle(IpcChannels.noteCommentsRead, (_event, id: unknown) =>
    requireNotes().readComments(requireId(id))
  )
  ipcMain.handle(IpcChannels.noteCommentsSave, (_event, id: unknown, comments: unknown) =>
    trackWrite(requireNotes().saveComments(requireId(id), comments))
  )

  ipcMain.handle(IpcChannels.bookmarksList, (): Promise<string[]> => requireBookmarks().list())
  ipcMain.handle(IpcChannels.bookmarksSet, (_event, ids: unknown): Promise<string[]> => {
    if (
      !Array.isArray(ids) ||
      ids.length > MAX_BOOKMARKS ||
      !ids.every((id) => typeof id === 'string' && id.length > 0)
    )
      throw new Error('Invalid bookmarks')
    return requireBookmarks().set(ids as string[])
  })

  ipcMain.handle(IpcChannels.diagramRead, (_event, id: unknown) =>
    requireDiagrams().read(requireId(id))
  )
  ipcMain.handle(
    IpcChannels.diagramSave,
    (_event, id: unknown, json: unknown, name: unknown, thumbnail: unknown) => {
      if (typeof json !== 'string') throw new Error('Invalid diagram content')
      if (name !== undefined && (typeof name !== 'string' || name.trim() === ''))
        throw new Error('Invalid name')
      if (thumbnail !== undefined && thumbnail !== null && typeof thumbnail !== 'string')
        throw new Error('Invalid thumbnail')
      return trackWrite(
        requireDiagrams().save(
          requireId(id),
          json,
          name === undefined ? undefined : (name as string).trim(),
          thumbnail
        )
      )
    }
  )
  ipcMain.handle(IpcChannels.projectRead, (_event, id: unknown) =>
    requireProjects().read(requireId(id))
  )
  ipcMain.handle(IpcChannels.projectUpdate, (_event, id: unknown, changes: unknown) => {
    if (!changes || typeof changes !== 'object') throw new Error('Invalid changes')
    const { name, description } = changes as Record<string, unknown>
    if (name !== undefined && typeof name !== 'string') throw new Error('Invalid name')
    if (description !== undefined && typeof description !== 'string')
      throw new Error('Invalid description')
    return trackWrite(
      requireProjects().update(requireId(id), {
        name: name as string | undefined,
        description: description as string | undefined
      })
    )
  })
  ipcMain.handle(IpcChannels.diagramThumbnail, (_event, id: unknown) =>
    requireDiagrams().thumbnail(requireId(id))
  )

  ipcMain.handle(
    IpcChannels.noteAddImage,
    (_event, id: unknown, bytes: unknown, fileName: unknown): Promise<string> => {
      if (!(bytes instanceof Uint8Array)) throw new Error('Invalid image data')
      if (typeof fileName !== 'string') throw new Error('Invalid image name')
      return requireNotes().addImage(requireId(id), bytes, fileName)
    }
  )

  ipcMain.handle(IpcChannels.linkPreview, (_event, url: unknown): Promise<LinkPreview | null> => {
    if (typeof url !== 'string') throw new Error('Invalid link')
    return links ? links.preview(url) : Promise.resolve(null)
  })

  ipcMain.handle(IpcChannels.vaultGetTree, (): VaultTree => {
    if (!vault) throw new Error('No vault is open')
    return vault.getTree()
  })
}
