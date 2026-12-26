import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { writeFile } from 'fs/promises'
import { basename, extname } from 'path'
import {
  IpcChannels,
  type DiagramExportFormat,
  type DiagramImportManyResult,
  type DiagramImportResult,
  type DiagramImportTree,
  type ExportFormat,
  type ExportResult
} from '../../shared/api'
import type { DiagramService } from '../services/DiagramService'
import { ImportService } from '../services/ImportService'
import { ExportService } from '../services/ExportService'
import type { NoteService } from '../services/NoteService'
import type { VaultService } from '../services/VaultService'
import { buildZip, planPdfTree } from '../services/pdfTree'
import { renderNotePdf, renderProjectPdf } from './pdf'
import { planProjectPdf } from '../services/projectPdf'

interface Open {
  vault: VaultService
  notes: NoteService
  diagrams: DiagramService
}

const FORMATS: ExportFormat[] = ['md', 'pdf', 'pdf-zip']
const DIAGRAM_FORMATS: DiagramExportFormat[] = ['excalidraw', 'png']
const MAX_PNG_BYTES = 200 * 1024 * 1024
// eslint-disable-next-line no-control-regex
const UNSAFE_FILE_CHARS = /[<>:"/\\|?*\u0000-\u001f]/g

/** Asks where to save, then writes. */
function chooseFile(
  parent: BrowserWindow | null,
  defaultPath: string,
  filter: { name: string; extensions: string[] }
): Promise<Electron.SaveDialogReturnValue> {
  const options = { title: 'Export', defaultPath, filters: [filter] }
  return parent ? dialog.showSaveDialog(parent, options) : dialog.showSaveDialog(options)
}

/** The path with the extension added when the user left it off. */
const withExtension = (path: string, ext: string): string =>
  extname(path).toLowerCase() === `.${ext}` ? path : `${path}.${ext}`

export async function saveNoteExport(
  { vault, notes }: Open,
  noteId: string,
  kind: ExportFormat,
  parent: BrowserWindow | null
): Promise<ExportResult> {
  const exporter = new ExportService(vault, notes)
  const ext = kind === 'pdf-zip' ? 'zip' : kind
  const choice = await chooseFile(parent, `${exporter.defaultName(noteId)}.${ext}`, {
    name: kind === 'md' ? 'Markdown' : kind === 'pdf-zip' ? 'Zip archive' : 'PDF',
    extensions: [ext]
  })
  if (choice.canceled || !choice.filePath) return { status: 'canceled' }

  if (kind === 'md') {
    const result = await exporter.exportMarkdown(noteId, choice.filePath)
    return { status: 'saved', fileName: result.fileName }
  }
  if (kind === 'pdf-zip') {
    // One PDF per page, rendered one after the other. A page that fails is skipped and
    // reported, so one bad page does not lose the rest.
    const files: { path: string; data: Uint8Array }[] = []
    const skipped: string[] = []
    for (const entry of planPdfTree(vault.getIndex(), noteId)) {
      try {
        files.push({ path: entry.path, data: await renderNotePdf(entry.id) })
      } catch {
        skipped.push(entry.title || 'Untitled')
      }
    }
    if (files.length === 0) throw new Error('No page could be exported')
    const zipPath = withExtension(choice.filePath, 'zip')
    await writeFile(zipPath, buildZip(files))
    return { status: 'saved', fileName: basename(zipPath), skipped }
  }
  const path = withExtension(choice.filePath, 'pdf')
  await writeFile(path, await renderNotePdf(noteId))
  return { status: 'saved', fileName: basename(path) }
}

/** `image` is the drawn picture for png and jpeg; an .excalidraw export copies the scene file. */
export async function saveDiagramExport(
  { vault, diagrams }: Open,
  diagramId: string,
  kind: DiagramExportFormat | 'jpeg',
  image: Uint8Array | undefined,
  parent: BrowserWindow | null
): Promise<ExportResult> {
  const item = vault.getIndex()[diagramId]
  const ext = kind === 'jpeg' ? 'jpg' : kind
  const name = item.title.replace(UNSAFE_FILE_CHARS, '-').trim() || 'diagram'
  const choice = await chooseFile(parent, `${name}.${ext}`, {
    name: kind === 'png' ? 'PNG image' : kind === 'jpeg' ? 'JPEG image' : 'Excalidraw',
    extensions: [ext]
  })
  if (choice.canceled || !choice.filePath) return { status: 'canceled' }
  const path = withExtension(choice.filePath, ext)
  if (kind === 'excalidraw') await diagrams.exportScene(diagramId, path)
  else await writeFile(path, image as Uint8Array)
  return { status: 'saved', fileName: basename(path) }
}

export async function saveProjectExport(
  { vault }: Open,
  projectId: string,
  children: boolean,
  parent: BrowserWindow | null
): Promise<ExportResult> {
  const project = vault.getIndex()[projectId]
  // The PDF is finished before the Save As dialog opens, so choosing a place only has to write
  // the file. The page shows "Preparing the PDF..." until then. When the dialog is canceled the
  // PDF is thrown away.
  const pdf = await renderProjectPdf(projectId, children)
  const name = project.title.replace(UNSAFE_FILE_CHARS, '-').trim() || 'project'
  const choice = await chooseFile(parent, `${name}.pdf`, { name: 'PDF', extensions: ['pdf'] })
  if (choice.canceled || !choice.filePath) return { status: 'canceled' }
  const path = withExtension(choice.filePath, 'pdf')
  await writeFile(path, pdf)
  return { status: 'saved', fileName: basename(path) }
}

/**
 * Export and "Show file in folder". The renderer only ever sends a note id and a format; the file
 * name and place come from the native Save As dialog, and file paths never reach the renderer.
 */
export function registerExportIpc(getOpen: () => Open | null): void {
  const open = (): Open => {
    const current = getOpen()
    if (!current) throw new Error('No vault is open')
    return current
  }
  const requireId = (id: unknown): string => {
    if (typeof id !== 'string' || id.length === 0) throw new Error('Invalid note id')
    return id
  }

  ipcMain.handle(
    IpcChannels.noteExport,
    async (event, id: unknown, format: unknown): Promise<ExportResult> => {
      const noteId = requireId(id)
      if (!FORMATS.includes(format as ExportFormat)) throw new Error('Invalid export format')
      const kind = format as ExportFormat
      const { vault } = open()
      if (!vault.getIndex()[noteId]) throw new Error(`Unknown note: ${noteId}`)

      return saveNoteExport(open(), noteId, kind, BrowserWindow.fromWebContents(event.sender))
    }
  )

  ipcMain.handle(
    IpcChannels.diagramExport,
    async (event, id: unknown, format: unknown, png: unknown): Promise<ExportResult> => {
      const diagramId = requireId(id)
      if (!DIAGRAM_FORMATS.includes(format as DiagramExportFormat))
        throw new Error('Invalid export format')
      const kind = format as DiagramExportFormat
      const { vault } = open()
      const item = vault.getIndex()[diagramId]
      if (!item || item.type !== 'diagram') throw new Error(`Unknown diagram: ${diagramId}`)
      if (kind === 'png') {
        if (!(png instanceof Uint8Array) || png.byteLength === 0)
          throw new Error('Invalid image data')
        if (png.byteLength > MAX_PNG_BYTES) throw new Error('The image is too large to export')
      }

      return saveDiagramExport(
        open(),
        diagramId,
        kind,
        png as Uint8Array | undefined,
        BrowserWindow.fromWebContents(event.sender)
      )
    }
  )

  ipcMain.handle(
    IpcChannels.diagramImport,
    async (_event, json: unknown, fileName: unknown): Promise<DiagramImportResult> => {
      const { diagrams } = open()
      const name = typeof fileName === 'string' ? basename(fileName) : 'diagram.excalidraw'
      if (typeof json !== 'string' || !/\.excalidraw$/i.test(name))
        return { status: 'invalid', fileName: name }
      try {
        return { status: 'imported', id: await diagrams.importScene(json, name) }
      } catch {
        return { status: 'invalid', fileName: name }
      }
    }
  )

  ipcMain.handle(
    IpcChannels.diagramImportMany,
    (_event, tree: unknown): Promise<DiagramImportManyResult> => {
      const { vault, diagrams } = open()
      return new ImportService(vault, diagrams).importMany(tree as DiagramImportTree)
    }
  )

  ipcMain.handle(IpcChannels.projectPdfPlan, (_event, id: unknown, includeChildren: unknown) => {
    const { vault } = open()
    return planProjectPdf(vault.getIndex(), requireId(id), includeChildren === true)
  })

  ipcMain.handle(
    IpcChannels.projectExportPdf,
    async (event, id: unknown, includeChildren: unknown): Promise<ExportResult> => {
      const projectId = requireId(id)
      const children = includeChildren === true
      const { vault } = open()
      const project = vault.getIndex()[projectId]
      if (!project || project.type !== 'project') throw new Error(`Unknown project: ${projectId}`)
      if (planProjectPdf(vault.getIndex(), projectId, children).length === 0)
        throw new Error('This project has no diagrams to export')

      return saveProjectExport(
        open(),
        projectId,
        children,
        BrowserWindow.fromWebContents(event.sender)
      )
    }
  )

  ipcMain.handle(IpcChannels.vaultRevealInFolder, (_event, id: unknown): void => {
    const { vault } = open()
    const itemId = requireId(id)
    const item = vault.getIndex()[itemId]
    if (!item) throw new Error(`Unknown item: ${itemId}`)
    shell.showItemInFolder(
      item.type === 'diagram' ? vault.diagramPath(itemId) : vault.notePath(itemId)
    )
  })
}
