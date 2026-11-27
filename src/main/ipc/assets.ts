import { net, protocol } from 'electron'
import { pathToFileURL } from 'url'
import { ASSET_SCHEME } from '../../shared/api'
import type { NoteService } from '../services/NoteService'

/** Must run before the app is ready. Lets the renderer load note images through cb-asset://. */
export function registerAssetScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: ASSET_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }
  ])
}

/**
 * Serves cb-asset://note/<noteId>/files/<name> from the open vault. Only image files directly
 * inside a note's files/ folder are served, so the renderer cannot read anything else on disk.
 */
export function registerAssetProtocol(getNotes: () => NoteService | null): void {
  protocol.handle(ASSET_SCHEME, async (request) => {
    const notFound = new Response('Not found', { status: 404 })
    try {
      const url = new URL(request.url)
      const [id, folder, name, ...rest] = url.pathname
        .split('/')
        .filter(Boolean)
        .map(decodeURIComponent)
      if (url.hostname !== 'note' || !id || folder !== 'files' || !name || rest.length > 0)
        return notFound
      const file = getNotes()?.imagePath(id, name)
      if (!file) return notFound
      return await net.fetch(pathToFileURL(file).toString())
    } catch {
      return notFound
    }
  })
}
