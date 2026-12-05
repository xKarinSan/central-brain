import type { DiagramImportFolder, DiagramImportTree } from '../../../shared/api'

/** A file the user picked: its path (folders joined with `/`, as `webkitRelativePath` has it) and its text. */
export interface PickedFile {
  path: string
  json: string
}

const isScene = (name: string): boolean => /\.excalidraw$/i.test(name)

/**
 * Turns picked files into what the import takes. A path with no folder in it is a loose file. In
 * `Root/sub/a.excalidraw`, `Root` and `sub` are folders, nested as they are on disk. Files that
 * are not `.excalidraw`, and anything inside a folder whose name starts with a dot (`.git`), are
 * left out and counted, so the summary can say how many were skipped.
 */
export function buildImportTree(picked: PickedFile[]): {
  tree: DiagramImportTree
  ignored: number
} {
  const tree: DiagramImportTree = { files: [], folders: [] }
  let ignored = 0
  for (const { path, json } of picked) {
    const parts = path.split(/[\\/]/).filter(Boolean)
    const name = parts.pop() ?? ''
    if (!isScene(name) || parts.some((p) => p.startsWith('.'))) {
      ignored++
      continue
    }
    if (!parts.length) {
      tree.files.push({ name, json })
      continue
    }
    let level: { folders: DiagramImportFolder[] } = tree
    let folder: DiagramImportFolder | null = null
    for (const part of parts) {
      let next: DiagramImportFolder | undefined = level.folders.find((f) => f.name === part)
      if (!next) {
        next = { name: part, files: [], folders: [] }
        level.folders.push(next)
      }
      level = next
      folder = next
    }
    folder?.files.push({ name, json })
  }
  return { tree, ignored }
}

/** How many `.excalidraw` files there are in the picked paths. */
export function countScenes(paths: string[]): number {
  return paths.filter(
    (p) =>
      isScene(p) &&
      !p
        .split(/[\\/]/)
        .slice(0, -1)
        .some((s) => s.startsWith('.'))
  ).length
}
