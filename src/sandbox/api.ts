/**
 * The sandbox's `window.api`. It does what the IPC handlers in src/main/ipc/*.ts do, in the page:
 * the same services, built on the filesystem shim (src/sandbox/fs.ts) instead of a vault folder.
 * What a browser cannot do (the watcher, link previews, Save As dialogs, the file manager) is
 * replaced or switched off here.
 */
import {
  MAX_SEARCH_QUERY,
  type Api,
  type AppInfo,
  type ArchivedFilter,
  type DiagramExportFormat,
  type DiagramImportResult,
  type ExportFormat,
  type ExportResult,
  type VaultChange
} from '../shared/api'
import { BookmarkService, MAX_BOOKMARKS } from '../main/services/BookmarkService'
import { ClipService } from '../main/services/ClipService'
import { DiagramService } from '../main/services/DiagramService'
import { ExportService } from '../main/services/ExportService'
import { ImportService } from '../main/services/ImportService'
import { NoteService } from '../main/services/NoteService'
import { ProjectService } from '../main/services/ProjectService'
import { SearchService } from '../main/services/SearchService'
import { TrashService } from '../main/services/TrashService'
import { VaultOperations } from '../main/services/VaultOperations'
import { VaultService } from '../main/services/VaultService'
import { buildZip } from '../main/services/pdfTree'
import { planProjectPdf } from '../main/services/projectPdf'
import { getFs, openBackend, type Dirent, type SandboxFs } from './fs'
import type { FsBackend } from './idb'

export const VAULT_ROOT = '/vault'
const EXPORT_ROOT = '/export-tmp'
const FILTERS: ArchivedFilter[] = ['all', 'notes', 'diagrams']
const MAX_PNG_BYTES = 200 * 1024 * 1024
// eslint-disable-next-line no-control-regex
const UNSAFE_FILE_CHARS = /[<>:"/\\|?*\u0000-\u001f]/g

/** The browser-only parts, passed in so the rest runs (and is tested) without a page. */
export interface SandboxHooks {
  /** Hands a file to the visitor through the browser's download. */
  download(fileName: string, data: Uint8Array | string, mime: string): void
  /** Opens the browser's print dialog on the note, once it has finished drawing. */
  printNote(id: string): Promise<void>
  /** The same for a project's diagrams (`/print-project`). */
  printProject(id: string, includeChildren: boolean): Promise<void>
  info: AppInfo
}

export interface Sandbox {
  api: Api
  fs: SandboxFs
  /** Where a note's image is kept in the shim, or null when the request is not a valid image. */
  imagePath(noteId: string, name: string): string | null
  /** Re-reads storage after another tab wrote to it, and tells the page if the vault changed. */
  syncFromStorage(): Promise<void>
  /** Deletes the vault. The page is reloaded afterwards, which seeds it again. */
  reset(): Promise<void>
}

export interface SandboxOptions {
  backend: FsBackend
  hooks: SandboxHooks
  /** Fills an empty storage with the demo vault. Runs only when there is no vault yet. */
  seed?: (fs: SandboxFs) => Promise<void>
}

function requireId(id: unknown): string {
  if (typeof id !== 'string' || id.length === 0) throw new Error('Invalid item id')
  return id
}

async function listFiles(fs: SandboxFs, root: string, folder = ''): Promise<string[]> {
  const found: string[] = []
  const here = folder ? `${root}/${folder}` : root
  for (const entry of (await fs.readdir(here, { withFileTypes: true })) as Dirent[]) {
    const path = folder ? `${folder}/${entry.name}` : entry.name
    if (entry.isDirectory()) found.push(...(await listFiles(fs, root, path)))
    else found.push(path)
  }
  return found
}

/** Opens the storage, seeds it when empty, and builds the services and `window.api` on it. */
export async function createSandbox(options: SandboxOptions): Promise<Sandbox> {
  const fs = await openBackend(options.backend)
  if (!fs.existsSync(VAULT_ROOT)) await options.seed?.(fs)

  const vault = new VaultService(VAULT_ROOT)
  await vault.init()
  const trash = new TrashService(vault)
  const notes = new NoteService(vault)
  const diagrams = new DiagramService(vault)
  const projects = new ProjectService(vault)
  const operations = new VaultOperations(vault)
  const bookmarks = new BookmarkService(vault)
  const searcher = new SearchService(vault)
  const clips = new ClipService(vault, notes)
  const exporter = new ExportService(vault, notes)

  const listeners = new Set<(change: VaultChange) => void>()
  const emit = (change: VaultChange): void => {
    for (const listener of listeners) listener(change)
  }

  async function exportNote(id: string, format: ExportFormat): Promise<ExportResult> {
    if (!vault.getIndex()[id]) throw new Error(`Unknown note: ${id}`)
    const name = exporter.defaultName(id) || 'untitled'
    if (format === 'pdf') {
      // The visitor saves the PDF from the browser's print dialog, so there is no file name to
      // report; the page just stops saying "Preparing the PDF...".
      await options.hooks.printNote(id)
      return { status: 'canceled' }
    }
    if (format !== 'md') throw new Error('This export is not available in the browser')

    // The same export as the app, into a scratch folder in the shim, then handed over as a download.
    const scratch = `${EXPORT_ROOT}/${crypto.randomUUID()}`
    try {
      await fs.mkdir(scratch, { recursive: true })
      const result = await exporter.exportMarkdown(id, `${scratch}/${name}.md`)
      if (result.imageCount === 0) {
        const text = (await fs.readFile(`${scratch}/${result.fileName}`, 'utf8')) as string
        options.hooks.download(result.fileName, text, 'text/markdown')
        return { status: 'saved', fileName: result.fileName }
      }
      const files: { path: string; data: Uint8Array }[] = []
      for (const path of await listFiles(fs, scratch)) {
        files.push({ path, data: (await fs.readFile(`${scratch}/${path}`)) as Uint8Array })
      }
      const zipName = `${name}.zip`
      options.hooks.download(zipName, buildZip(files), 'application/zip')
      return { status: 'saved', fileName: zipName }
    } finally {
      await fs.rm(scratch, { recursive: true, force: true })
    }
  }

  async function exportDiagram(
    id: string,
    format: DiagramExportFormat,
    png?: Uint8Array
  ): Promise<ExportResult> {
    const item = vault.getIndex()[id]
    if (!item || item.type !== 'diagram') throw new Error(`Unknown diagram: ${id}`)
    const base = item.title.replace(UNSAFE_FILE_CHARS, '-').trim() || 'diagram'
    if (format === 'png') {
      if (!(png instanceof Uint8Array) || png.byteLength === 0)
        throw new Error('Invalid image data')
      if (png.byteLength > MAX_PNG_BYTES) throw new Error('The image is too large to export')
      options.hooks.download(`${base}.png`, png, 'image/png')
      return { status: 'saved', fileName: `${base}.png` }
    }
    const { json } = await diagrams.read(id)
    options.hooks.download(`${base}.excalidraw`, json, 'application/json')
    return { status: 'saved', fileName: `${base}.excalidraw` }
  }

  const api: Api = {
    // The web sandbox has no Node, so there is no MCP server to talk to.
    mcp: {
      status: async () => ({ enabled: false, running: false, url: '', token: '', error: '' }),
      setEnabled: () => Promise.reject(new Error('Not available in the browser')),
      newToken: () => Promise.reject(new Error('Not available in the browser')),
      reply: async () => {},
      onEvent: () => () => {}
    },
    app: { getInfo: async () => options.hooks.info },
    // The web sandbox is reloaded to update it.
    update: {
      ready: async () => null,
      install: async () => {},
      onReady: () => () => {}
    },
    note: {
      read: (id) => notes.read(requireId(id)),
      save: (id, markdown, title) => notes.save(requireId(id), markdown, title),
      addImage: (id, bytes, fileName) => notes.addImage(requireId(id), bytes, fileName),
      export: (id, format) => exportNote(requireId(id), format),
      readComments: (id) => notes.readComments(requireId(id)),
      saveComments: (id, comments) => notes.saveComments(requireId(id), comments)
    },
    diagram: {
      read: (id) => diagrams.read(requireId(id)),
      save: async (id, json, name, thumbnail) => {
        if (name !== undefined && name.trim() === '') throw new Error('Invalid name')
        return diagrams.save(requireId(id), json, name?.trim(), thumbnail)
      },
      export: (id, format, png) => exportDiagram(requireId(id), format, png),
      thumbnail: (id) => diagrams.thumbnail(requireId(id)),
      import: async (json, fileName): Promise<DiagramImportResult> => {
        const name = fileName.split(/[\\/]/).pop() || 'diagram.excalidraw'
        if (!/\.excalidraw$/i.test(name)) return { status: 'invalid', fileName: name }
        try {
          return { status: 'imported', id: await diagrams.importScene(json, name) }
        } catch {
          return { status: 'invalid', fileName: name }
        }
      },
      importMany: (tree) => new ImportService(vault, diagrams).importMany(tree)
    },
    project: {
      read: (id) => projects.read(requireId(id)),
      update: (id, changes) => projects.update(requireId(id), changes),
      pdfPlan: async (id, includeChildren) =>
        planProjectPdf(vault.getIndex(), requireId(id), includeChildren === true),
      exportPdf: async (id, includeChildren) => {
        const projectId = requireId(id)
        const children = includeChildren === true
        if (planProjectPdf(vault.getIndex(), projectId, children).length === 0)
          throw new Error('This project has no diagrams to export')
        // The visitor saves from the browser's print dialog, so there is no file name to report.
        await options.hooks.printProject(projectId, children)
        return { status: 'canceled' }
      }
    },
    bookmarks: {
      list: () => bookmarks.list(),
      set: async (ids) => {
        if (ids.length > MAX_BOOKMARKS || !ids.every((id) => typeof id === 'string' && id))
          throw new Error('Invalid bookmarks')
        return bookmarks.set(ids)
      }
    },
    video: {
      // The page captures its own tab instead (editor/videoSnapshot.ts).
      capture: async () => {
        throw new Error('Window capture is not available in the browser')
      },
      frame: async () => {
        throw new Error('Reading a video frame is not available in the browser')
      }
    },
    browser: {
      // A page cannot read or frame other sites, so the browser tab is a paste-in capture pad here
      // (pages/BrowserPage.tsx) and never asks for a page.
      pick: async () => {
        throw new Error('Picking in a web page is not available in the browser')
      },
      capture: async () => {
        throw new Error('Capturing a web page is not available in the browser')
      },
      onShortcut: () => () => {},
      handoffStart: async () => {
        throw new Error('Signing in through Chrome is not available in the browser')
      },
      handoffCancel: async () => {},
      onHandoffDone: () => () => {}
    },
    clip: {
      begin: () => clips.begin(),
      addImage: (bytes, fileName) => clips.addImage(bytes, fileName),
      save: (input) => clips.save(input),
      read: () => clips.read(),
      pasteInto: (noteId) => clips.pasteInto(requireId(noteId)),
      createNote: (parentId) =>
        clips.createNote(parentId === undefined ? undefined : requireId(parentId))
    },
    link: {
      // Browsers do not let a page read another site's HTML (CORS), so there is no preview card.
      // The link stays a plain link.
      preview: async () => null
    },
    vault: {
      revealInFolder: async () => {}, // there is no folder to show; the buttons are hidden
      getStatus: async () => ({ state: 'ready', path: 'Browser storage' }),
      pickFolder: async () => ({ state: 'ready', path: 'Browser storage' }),
      getTree: async () => vault.getTree(),
      getHome: async () => vault.getHome(),
      trash: (id) => trash.trash(requireId(id)),
      restore: (id) => trash.restore(requireId(id)),
      purge: (id) => trash.purge(requireId(id)),
      move: (id, parentId) => operations.move(requireId(id), parentId),
      duplicate: (id) => operations.duplicate(requireId(id)),
      listArchived: async (filter) => {
        if (!FILTERS.includes(filter)) throw new Error('Invalid archive filter')
        return trash.listArchived(filter)
      },
      search: async (query) => {
        if (typeof query !== 'string' || query.length > MAX_SEARCH_QUERY)
          throw new Error('Invalid search query')
        return searcher.search(query)
      },
      onChanged: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      create: (type, parentId) => vault.createItem(type, parentId)
    }
  }

  return {
    api,
    fs,
    imagePath: (noteId, name) => notes.imagePath(noteId, name),
    async syncFromStorage() {
      // Between two of this tab's own writes, so a save in progress is not cut in half.
      await vault.runExclusive(() => getFs().reload())
      if ((await vault.refresh()) === 'changed') emit('changed')
    },
    async reset() {
      await fs.reset()
    }
  }
}
