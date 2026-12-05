import type { ProjectPdfPage, VaultIndex } from '../../shared/api'

const byName = (
  [ia, a]: [string, { title: string }],
  [ib, b]: [string, { title: string }]
): number => a.title.localeCompare(b.title) || (ia < ib ? -1 : ia > ib ? 1 : 0)

/**
 * The pages of a PDF of a project: one per live diagram. The project's own diagrams come first
 * (by name), then, when `includeChildren`, each sub-project in name order with its own diagrams
 * and sub-projects after it. Each page carries the names of the projects around it, the exported
 * project first. Anything in the trash, and everything under a trashed project, is left out.
 */
export function planProjectPdf(
  index: VaultIndex,
  projectId: string,
  includeChildren: boolean
): ProjectPdfPage[] {
  const root = index[projectId]
  if (!root || root.type !== 'project') throw new Error(`Unknown project: ${projectId}`)
  const pages: ProjectPdfPage[] = []

  const walk = (id: string, path: string[]): void => {
    const here = Object.entries(index).filter(([, item]) => item.parent === id && !item.deleted)
    for (const [diagramId, item] of here.filter(([, i]) => i.type === 'diagram').sort(byName))
      pages.push({ diagramId, diagramName: item.title, projectPath: path })
    if (!includeChildren) return
    for (const [childId, child] of here.filter(([, i]) => i.type === 'project').sort(byName))
      walk(childId, [...path, child.title])
  }
  walk(projectId, [root.title])
  return pages
}
