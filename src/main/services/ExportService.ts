import { copyFile, mkdir, stat } from 'fs/promises'
import { basename, dirname, extname, isAbsolute, join } from 'path'
import { diagramRefs } from '../../shared/diagramLink'
import { atomicWrite } from './atomicWrite'
import { prepareMarkdownExport, safeFileName } from './exportMarkdown'
import type { NoteService } from './NoteService'
import type { VaultService } from './VaultService'

export interface MarkdownExportResult {
  /** Name of the .md file that was written (no folder). */
  fileName: string
  /** How many images were copied next to it. */
  imageCount: number
}

/** Writes a note out of the vault as a standalone Markdown file with its images beside it. */
export class ExportService {
  constructor(
    private readonly vault: VaultService,
    private readonly notes: NoteService
  ) {}

  /** A good file name to offer in the Save As dialog, without an extension. */
  defaultName(id: string): string {
    return safeFileName(this.vault.getIndex()[id]?.title ?? '')
  }

  /**
   * Exports a note to `targetPath` (a `.md` is added if missing). Its images go in a folder named
   * `<file name>.assets` beside it, and the text links to them there.
   */
  async exportMarkdown(id: string, targetPath: string): Promise<MarkdownExportResult> {
    if (!isAbsolute(targetPath)) throw new Error('The export path must be absolute')
    const target = extname(targetPath).toLowerCase() === '.md' ? targetPath : `${targetPath}.md`
    const assetsFolder = `${basename(target, extname(target))}.assets`

    const note = await this.notes.read(id) // throws for an unknown note
    const index = this.vault.getIndex()
    // A diagram is exported as the picture cached for Home; one without a picture is named in text.
    const thumbnails = new Set<string>()
    for (const diagramId of diagramRefs(note.markdown)) {
      if (await isFile(join(this.vault.diagramDir(diagramId), 'thumbnail.svg')))
        thumbnails.add(diagramId)
    }
    const prepared = prepareMarkdownExport(note.markdown, {
      title: note.title,
      assetsFolder,
      childTitle: (childId) => {
        const child = index[childId]
        return child && child.type === 'note' && !child.deleted ? child.title : undefined
      },
      diagram: (diagramId) => {
        const item = index[diagramId]
        if (!item || item.type !== 'diagram' || item.deleted) return undefined
        return { title: item.title, hasImage: thumbnails.has(diagramId) }
      }
    })

    // Images first and the text last, so a failure never leaves a file pointing at nothing.
    let imageCount = 0
    for (const name of prepared.images) {
      const source = this.notes.imagePath(id, name)
      if (!source || !(await isFile(source))) continue // a broken link stays as it was written
      const destination = join(dirname(target), assetsFolder, name)
      await mkdir(dirname(destination), { recursive: true })
      await copyFile(source, destination)
      imageCount++
    }
    for (const diagramId of prepared.diagrams) {
      const destination = join(dirname(target), assetsFolder, `diagram-${diagramId}.svg`)
      await mkdir(dirname(destination), { recursive: true })
      await copyFile(join(this.vault.diagramDir(diagramId), 'thumbnail.svg'), destination)
      imageCount++
    }
    await atomicWrite(target, prepared.markdown)
    return { fileName: basename(target), imageCount }
  }
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile()
  } catch {
    return false
  }
}
