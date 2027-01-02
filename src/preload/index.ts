import { contextBridge, ipcRenderer } from 'electron'
import { IpcChannels, type Api } from '../shared/api'

const api: Api = {
  mcp: {
    status: () => ipcRenderer.invoke(IpcChannels.mcpStatus),
    setEnabled: (enabled) => ipcRenderer.invoke(IpcChannels.mcpSetEnabled, enabled),
    newToken: () => ipcRenderer.invoke(IpcChannels.mcpNewToken),
    reply: (requestId, ok) => ipcRenderer.invoke(IpcChannels.mcpReply, requestId, ok),
    onEvent: (listener) => {
      const handler = (_event: unknown, message: unknown): void =>
        listener(message as Parameters<typeof listener>[0])
      ipcRenderer.on(IpcChannels.mcpEvent, handler)
      return () => ipcRenderer.removeListener(IpcChannels.mcpEvent, handler)
    }
  },
  app: {
    getInfo: () => ipcRenderer.invoke(IpcChannels.appGetInfo)
  },
  update: {
    ready: () => ipcRenderer.invoke(IpcChannels.updateReady),
    install: () => ipcRenderer.invoke(IpcChannels.updateInstall),
    onReady: (listener) => {
      const handler = (_event: unknown, version: unknown): void => listener(String(version))
      ipcRenderer.on(IpcChannels.updateDownloaded, handler)
      return () => ipcRenderer.removeListener(IpcChannels.updateDownloaded, handler)
    }
  },
  note: {
    read: (id) => ipcRenderer.invoke(IpcChannels.noteRead, id),
    save: (id, markdown, title) => ipcRenderer.invoke(IpcChannels.noteSave, id, markdown, title),
    addImage: (id, bytes, fileName) =>
      ipcRenderer.invoke(IpcChannels.noteAddImage, id, bytes, fileName),
    export: (id, format) => ipcRenderer.invoke(IpcChannels.noteExport, id, format),
    readComments: (id) => ipcRenderer.invoke(IpcChannels.noteCommentsRead, id),
    saveComments: (id, comments) => ipcRenderer.invoke(IpcChannels.noteCommentsSave, id, comments)
  },
  diagram: {
    read: (id) => ipcRenderer.invoke(IpcChannels.diagramRead, id),
    save: (id, json, name, thumbnail) =>
      ipcRenderer.invoke(IpcChannels.diagramSave, id, json, name, thumbnail),
    export: (id, format, png) => ipcRenderer.invoke(IpcChannels.diagramExport, id, format, png),
    thumbnail: (id) => ipcRenderer.invoke(IpcChannels.diagramThumbnail, id),
    import: (json, fileName) => ipcRenderer.invoke(IpcChannels.diagramImport, json, fileName),
    importMany: (tree) => ipcRenderer.invoke(IpcChannels.diagramImportMany, tree)
  },
  project: {
    read: (id) => ipcRenderer.invoke(IpcChannels.projectRead, id),
    update: (id, changes) => ipcRenderer.invoke(IpcChannels.projectUpdate, id, changes),
    pdfPlan: (id, includeChildren) =>
      ipcRenderer.invoke(IpcChannels.projectPdfPlan, id, includeChildren),
    exportPdf: (id, includeChildren) =>
      ipcRenderer.invoke(IpcChannels.projectExportPdf, id, includeChildren)
  },
  bookmarks: {
    list: () => ipcRenderer.invoke(IpcChannels.bookmarksList),
    set: (ids) => ipcRenderer.invoke(IpcChannels.bookmarksSet, ids)
  },
  video: {
    capture: (rect) => ipcRenderer.invoke(IpcChannels.videoCapture, rect),
    frame: (key) => ipcRenderer.invoke(IpcChannels.videoFrame, key)
  },
  browser: {
    pick: (guestId, op) => ipcRenderer.invoke(IpcChannels.browserPick, guestId, op),
    capture: (guestId) => ipcRenderer.invoke(IpcChannels.browserCapture, guestId),
    onShortcut: (listener) => {
      const handler = (_event: unknown, shortcut: unknown): void => {
        if (typeof shortcut !== 'object' || shortcut === null) return
        const s = shortcut as Record<string, unknown>
        listener({
          key: String(s.key ?? ''),
          ctrlKey: s.ctrlKey === true,
          metaKey: s.metaKey === true,
          shiftKey: s.shiftKey === true,
          altKey: s.altKey === true
        })
      }
      ipcRenderer.on(IpcChannels.browserShortcut, handler)
      return () => ipcRenderer.removeListener(IpcChannels.browserShortcut, handler)
    },
    handoffStart: (guestId) => ipcRenderer.invoke(IpcChannels.browserHandoffStart, guestId),
    handoffCancel: () => ipcRenderer.invoke(IpcChannels.browserHandoffCancel),
    onHandoffDone: (listener) => {
      const handler = (_event: unknown, done: unknown): void => {
        if (typeof done !== 'object' || done === null) return
        const d = done as Record<string, unknown>
        if (typeof d.guestId !== 'number') return
        listener({
          guestId: d.guestId,
          count: typeof d.count === 'number' ? d.count : 0,
          error: typeof d.error === 'string' ? d.error : ''
        })
      }
      ipcRenderer.on(IpcChannels.browserHandoffDone, handler)
      return () => ipcRenderer.removeListener(IpcChannels.browserHandoffDone, handler)
    }
  },
  clip: {
    begin: () => ipcRenderer.invoke(IpcChannels.clipBegin),
    addImage: (bytes, fileName) => ipcRenderer.invoke(IpcChannels.clipAddImage, bytes, fileName),
    save: (input) => ipcRenderer.invoke(IpcChannels.clipSave, input),
    read: () => ipcRenderer.invoke(IpcChannels.clipRead),
    pasteInto: (noteId) => ipcRenderer.invoke(IpcChannels.clipPasteInto, noteId),
    createNote: (parentId) => ipcRenderer.invoke(IpcChannels.clipCreateNote, parentId)
  },
  link: {
    preview: (url) => ipcRenderer.invoke(IpcChannels.linkPreview, url)
  },
  vault: {
    revealInFolder: (id) => ipcRenderer.invoke(IpcChannels.vaultRevealInFolder, id),
    getStatus: () => ipcRenderer.invoke(IpcChannels.vaultGetStatus),
    pickFolder: () => ipcRenderer.invoke(IpcChannels.vaultPickFolder),
    getTree: () => ipcRenderer.invoke(IpcChannels.vaultGetTree),
    getHome: () => ipcRenderer.invoke(IpcChannels.vaultGetHome),
    trash: (id) => ipcRenderer.invoke(IpcChannels.vaultTrash, id),
    restore: (id) => ipcRenderer.invoke(IpcChannels.vaultRestore, id),
    purge: (id) => ipcRenderer.invoke(IpcChannels.vaultPurge, id),
    move: (id, parentId) => ipcRenderer.invoke(IpcChannels.vaultMove, id, parentId),
    duplicate: (id) => ipcRenderer.invoke(IpcChannels.vaultDuplicate, id),
    listArchived: (filter) => ipcRenderer.invoke(IpcChannels.vaultListArchived, filter),
    search: (query) => ipcRenderer.invoke(IpcChannels.vaultSearch, query),
    onChanged: (listener) => {
      // Wrapped so the IPC event object never reaches the renderer.
      const handler = (_event: unknown, change: unknown): void =>
        listener(change === 'unavailable' ? 'unavailable' : 'changed')
      ipcRenderer.on(IpcChannels.vaultChanged, handler)
      return () => ipcRenderer.removeListener(IpcChannels.vaultChanged, handler)
    },
    create: (type, parentId) => ipcRenderer.invoke(IpcChannels.vaultCreate, type, parentId)
  }
}

contextBridge.exposeInMainWorld('api', api)
