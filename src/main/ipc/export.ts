import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { writeFile } from 'fs/promises'
import { basename, extname } from 'path'
import { IpcChannels, type ExportFormat, type ExportResult } from '../../shared/api'
import { ExportService } from '../services/ExportService'
import type { NoteService } from '../services/NoteService'
import type { VaultService } from '../services/VaultService'
import { renderNotePdf } from './pdf'

interface Open {
  vault: VaultService
  notes: NoteService
}

const FORMATS: ExportFormat[] = ['md', 'pdf']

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
      const { vault, notes } = open()
      const exporter = new ExportService(vault, notes)
      if (!vault.getIndex()[noteId]) throw new Error(`Unknown note: ${noteId}`)

      const parent = BrowserWindow.fromWebContents(event.sender)
      const options = {
        title: 'Export',
        defaultPath: `${exporter.defaultName(noteId)}.${kind}`,
        filters:
          kind === 'md'
            ? [{ name: 'Markdown', extensions: ['md'] }]
            : [{ name: 'PDF', extensions: ['pdf'] }]
      }
      const choice = parent
        ? await dialog.showSaveDialog(parent, options)
        : await dialog.showSaveDialog(options)
      if (choice.canceled || !choice.filePath) return { status: 'canceled' }

      if (kind === 'md') {
        const result = await exporter.exportMarkdown(noteId, choice.filePath)
        return { status: 'saved', fileName: result.fileName }
      }
      const path =
        extname(choice.filePath).toLowerCase() === '.pdf'
          ? choice.filePath
          : `${choice.filePath}.pdf`
      await writeFile(path, await renderNotePdf(noteId))
      return { status: 'saved', fileName: basename(path) }
    }
  )

  ipcMain.handle(IpcChannels.vaultRevealInFolder, (_event, id: unknown): void => {
    const { vault } = open()
    const noteId = requireId(id)
    if (!vault.getIndex()[noteId]) throw new Error(`Unknown item: ${noteId}`)
    shell.showItemInFolder(vault.notePath(noteId))
  })
}
