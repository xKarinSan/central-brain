import { ipcMain } from 'electron'
import { IpcChannels, type Clip, type ClipInput } from '../../shared/api'
import type { ClipService } from '../services/ClipService'

function requireClips(get: () => ClipService | null): ClipService {
  const clips = get()
  if (!clips) throw new Error('No vault is open')
  return clips
}

function requireId(id: unknown): string {
  if (typeof id !== 'string' || id.length === 0) throw new Error('Invalid item id')
  return id
}

/** The clip taken from a website (plan 10): a thin facade over ClipService. */
export function registerClipIpc(get: () => ClipService | null): void {
  ipcMain.handle(IpcChannels.clipBegin, (): Promise<string> => requireClips(get).begin())
  ipcMain.handle(
    IpcChannels.clipAddImage,
    (_event, bytes: unknown, fileName: unknown): Promise<string> => {
      if (!(bytes instanceof Uint8Array) || typeof fileName !== 'string')
        throw new Error('Invalid image')
      return requireClips(get).addImage(bytes, fileName)
    }
  )
  ipcMain.handle(IpcChannels.clipSave, (_event, input: unknown): Promise<Clip> =>
    requireClips(get).save(input as ClipInput)
  )
  ipcMain.handle(IpcChannels.clipRead, (): Promise<Clip | null> => requireClips(get).read())
  ipcMain.handle(IpcChannels.clipPasteInto, (_event, noteId: unknown): Promise<string> =>
    requireClips(get).pasteInto(requireId(noteId))
  )
  ipcMain.handle(IpcChannels.clipCreateNote, (_event, parentId: unknown): Promise<string> =>
    requireClips(get).createNote(parentId === undefined ? undefined : requireId(parentId))
  )
}
