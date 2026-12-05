import {
  MAX_IMPORT_FILES,
  type DiagramImportFolder,
  type DiagramImportManyResult,
  type DiagramImportTree
} from '../../shared/api'
import { MAX_SCENE_BYTES, isExcalidrawScene, type DiagramService } from './DiagramService'
import { ProjectService } from './ProjectService'
import type { VaultService } from './VaultService'

const MAX_NAME = 120

/** The file name without its folders, or an empty string for a name that is not `.excalidraw`. */
function sceneName(name: unknown): string {
  if (typeof name !== 'string') return ''
  const base = name.split(/[\\/]/).pop() ?? ''
  return /\.excalidraw$/i.test(base) ? base : ''
}

/** Why a file cannot be imported, or null when it can. */
function problem(json: unknown): string | null {
  if (typeof json !== 'string') return 'Not a text file'
  if (json.length > MAX_SCENE_BYTES) return 'The file is too large'
  return isExcalidrawScene(json) ? null : 'Not an Excalidraw file'
}

function countFiles(tree: Pick<DiagramImportTree, 'files' | 'folders'>): number {
  return tree.files.length + tree.folders.reduce((sum, f) => sum + countFiles(f), 0)
}

/**
 * Imports several `.excalidraw` files, or folders of them, in one go. A folder becomes a project
 * named after it (empty description), its files keep their names, and its sub-folders become
 * child projects. A loose file gets a project of its own, as in a single import.
 *
 * Nothing is created for a bad file, or for a folder with no good file anywhere below it, so a
 * failed import leaves no empty projects behind. A file that fails is listed and the rest still
 * come in.
 */
export class ImportService {
  private readonly projects: ProjectService

  constructor(
    private readonly vault: VaultService,
    private readonly diagrams: DiagramService
  ) {
    this.projects = new ProjectService(vault)
  }

  async importMany(tree: DiagramImportTree): Promise<DiagramImportManyResult> {
    if (!tree || !Array.isArray(tree.files) || !Array.isArray(tree.folders))
      throw new Error('Nothing to import')
    if (countFiles(tree) > MAX_IMPORT_FILES)
      throw new Error(`Too many files: at most ${MAX_IMPORT_FILES} at a time`)

    const result: DiagramImportManyResult = { imported: 0, failed: [], open: null }
    const loose: string[] = []

    for (const file of tree.files) {
      const name = sceneName(file?.name)
      const why = name ? problem(file.json) : 'Not an .excalidraw file'
      if (why) {
        result.failed.push({ name: String(file?.name ?? ''), reason: why })
        continue
      }
      try {
        loose.push(await this.diagrams.importScene(file.json, name))
        result.imported++
      } catch (err) {
        result.failed.push({ name, reason: reason(err) })
      }
    }

    let firstProject: string | null = null
    for (const folder of tree.folders) {
      const id = await this.importFolder(folder, null, result)
      firstProject ??= id
    }
    // One file, or a folder: open it. Several loose files: stay where you are, they are in the sidebar.
    if (firstProject) result.open = { kind: 'project', id: firstProject }
    else if (result.imported === 1 && loose.length === 1)
      result.open = { kind: 'diagram', id: loose[0] }
    return result
  }

  /** Makes the project for a folder and fills it. Resolves with its id, or null when it had nothing to import. */
  private async importFolder(
    folder: DiagramImportFolder,
    parent: string | null,
    result: DiagramImportManyResult
  ): Promise<string | null> {
    const good: { name: string; json: string }[] = []
    for (const file of folder.files ?? []) {
      const name = sceneName(file?.name)
      const why = name ? problem(file.json) : 'Not an .excalidraw file'
      if (why) result.failed.push({ name: String(file?.name ?? ''), reason: why })
      else good.push({ name, json: file.json })
    }
    const subfolders = (folder.folders ?? []).filter((f) => hasGoodFile(f))
    if (!good.length && !subfolders.length) return null

    const id = await this.vault.createItem('project', parent)
    await this.projects.update(id, { name: this.projectName(folder.name, id, parent) })
    for (const file of good) {
      try {
        await this.diagrams.importScene(file.json, file.name, id)
        result.imported++
      } catch (err) {
        result.failed.push({ name: file.name, reason: reason(err) })
      }
    }
    for (const sub of subfolders) await this.importFolder(sub, id, result)
    return id
  }

  /**
   * The folder's name, made unique among the live projects beside it (`Plans`, `Plans (2)`), the
   * ones already in the vault and the ones this import made. `id` is the new project, left out.
   */
  private projectName(raw: unknown, id: string, parent: string | null): string {
    const base =
      (typeof raw === 'string' ? raw.trim() : '').slice(0, MAX_NAME) || 'Untitled project'
    const taken = new Set<string>()
    for (const [otherId, item] of Object.entries(this.vault.getIndex())) {
      if (otherId !== id && item.type === 'project' && !item.deleted && item.parent === parent)
        taken.add(item.title.trim().toLowerCase())
    }
    let name = base
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} (${n})`
    return name
  }
}

/** Whether a folder, or a folder below it, holds at least one importable file. */
function hasGoodFile(folder: DiagramImportFolder): boolean {
  const own = (folder?.files ?? []).some((f) => sceneName(f?.name) && problem(f.json) === null)
  return own || (folder?.folders ?? []).some(hasGoodFile)
}

const reason = (err: unknown): string => (err instanceof Error ? err.message : 'Could not import')
