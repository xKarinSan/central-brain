import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useVaultStore } from '../store/vaultStore'

interface FilePickerWindow {
  showOpenFilePicker?: (options: {
    types: { description: string; accept: Record<string, string[]> }[]
    excludeAcceptAllOption: boolean
    multiple: boolean
  }) => Promise<{ getFile: () => Promise<File> }[]>
}

/**
 * Asks for one `.excalidraw` file. The picker offers that type only (no "All files" choice); the
 * plain file input is the fallback where the picker does not exist. Resolves null when canceled.
 */
async function pickExcalidrawFile(): Promise<File | null> {
  const picker = (window as unknown as FilePickerWindow).showOpenFilePicker
  if (picker) {
    try {
      const [handle] = await picker({
        types: [{ description: 'Excalidraw', accept: { 'application/json': ['.excalidraw'] } }],
        excludeAcceptAllOption: true,
        multiple: false
      })
      return await handle.getFile()
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return null
      throw err
    }
  }
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.excalidraw'
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.oncancel = () => resolve(null)
    input.click()
  })
}

/** Imports a picked `.excalidraw` file as a new diagram and opens it. */
export function useImportDiagram(): () => void {
  const navigate = useNavigate()
  const refresh = useVaultStore((s) => s.refresh)
  return useCallback(() => {
    void (async () => {
      try {
        const file = await pickExcalidrawFile()
        if (!file) return
        if (!/\.excalidraw$/i.test(file.name)) {
          window.alert('Only .excalidraw files can be imported.')
          return
        }
        const result = await window.api.diagram.import(await file.text(), file.name)
        if (result.status === 'imported') {
          await refresh()
          navigate(`/diagram/${result.id}`)
        } else {
          window.alert(`“${file.name}” is not a valid Excalidraw file, so it was not imported.`)
        }
      } catch (err) {
        window.alert(`The file could not be imported: ${err instanceof Error ? err.message : err}`)
      }
    })()
  }, [navigate, refresh])
}
