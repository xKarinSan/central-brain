import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { MAX_IMPORT_FILES, type DiagramImportManyResult } from '../../../shared/api'
import { buildImportTree, countScenes, type PickedFile } from '../lib/importTree'
import { useVaultStore } from '../store/vaultStore'

export type ImportKind = 'files' | 'folder'

interface FilePickerWindow {
  showOpenFilePicker?: (options: {
    types: { description: string; accept: Record<string, string[]> }[]
    excludeAcceptAllOption: boolean
    multiple: boolean
  }) => Promise<{ getFile: () => Promise<File> }[]>
}

/** Where the user's pick came from: the file, and its path under the picked folder (if any). */
interface Pick {
  file: File
  path: string
}

/**
 * Asks for `.excalidraw` files. The picker offers that type only (no "All files" choice); the
 * plain file input is the fallback where the picker does not exist. Resolves [] when canceled.
 */
async function pickFiles(): Promise<Pick[]> {
  const picker = (window as unknown as FilePickerWindow).showOpenFilePicker
  if (picker) {
    try {
      const handles = await picker({
        types: [{ description: 'Excalidraw', accept: { 'application/json': ['.excalidraw'] } }],
        excludeAcceptAllOption: true,
        multiple: true
      })
      const files = await Promise.all(handles.map((h) => h.getFile()))
      return files.map((file) => ({ file, path: file.name }))
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return []
      throw err
    }
  }
  return fromInput(false)
}

/**
 * Asks for a folder. The file input with `webkitdirectory` works in every current browser and in
 * Electron, and gives each file's path under the folder, so one code path serves all of them.
 */
function pickFolder(): Promise<Pick[]> {
  return fromInput(true)
}

function fromInput(folder: boolean): Promise<Pick[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    if (folder) input.webkitdirectory = true
    else {
      input.accept = '.excalidraw'
      input.multiple = true
    }
    input.onchange = () =>
      resolve(
        Array.from(input.files ?? []).map((file) => ({
          file,
          path: folder && file.webkitRelativePath ? file.webkitRelativePath : file.name
        }))
      )
    input.oncancel = () => resolve([])
    input.click()
  })
}

/** A short account of what an import did, or null when it all went through without a remark. */
export function importSummary(result: DiagramImportManyResult, ignored: number): string | null {
  const lines: string[] = []
  if (result.failed.length) {
    lines.push(
      `${result.failed.length} ${result.failed.length === 1 ? 'file was' : 'files were'} not imported:`,
      ...result.failed.slice(0, 8).map((f) => `• ${f.name}: ${f.reason}`)
    )
    if (result.failed.length > 8) lines.push(`• and ${result.failed.length - 8} more`)
  }
  if (ignored) lines.push(`${ignored} other ${ignored === 1 ? 'file was' : 'files were'} skipped.`)
  if (!lines.length) return null
  const head =
    result.imported === 0
      ? 'Nothing was imported.'
      : `Imported ${result.imported} ${result.imported === 1 ? 'diagram' : 'diagrams'}.`
  return [head, ...lines].join('\n')
}

/**
 * Imports `.excalidraw` files, or a folder of them: a folder becomes a project, its sub-folders
 * child projects. Opens what came in when it is one diagram or one folder, and says what was
 * skipped.
 */
export function useImportDiagram(): (kind?: ImportKind) => void {
  const navigate = useNavigate()
  const refresh = useVaultStore((s) => s.refresh)
  return useCallback(
    (kind: ImportKind = 'files') => {
      void (async () => {
        try {
          const picks = await (kind === 'folder' ? pickFolder() : pickFiles())
          if (!picks.length) return
          if (countScenes(picks.map((p) => p.path)) > MAX_IMPORT_FILES) {
            window.alert(`That is too many files. Import at most ${MAX_IMPORT_FILES} at a time.`)
            return
          }
          const read: PickedFile[] = []
          for (const { file, path } of picks) {
            // Only the Excalidraw files are read; the rest are counted as skipped.
            read.push({ path, json: /\.excalidraw$/i.test(file.name) ? await file.text() : '' })
          }
          const { tree, ignored } = buildImportTree(read)
          if (!tree.files.length && !tree.folders.length) {
            window.alert('There are no .excalidraw files to import.')
            return
          }
          const result = await window.api.diagram.importMany(tree)
          await refresh()
          const summary = importSummary(result, ignored)
          if (summary) window.alert(summary)
          if (result.open)
            navigate(`/${result.open.kind === 'project' ? 'project' : 'diagram'}/${result.open.id}`)
        } catch (err) {
          window.alert(
            `The files could not be imported: ${err instanceof Error ? err.message : err}`
          )
        }
      })()
    },
    [navigate, refresh]
  )
}
