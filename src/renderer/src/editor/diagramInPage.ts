import type { Editor } from '@tiptap/core'
import { findNote } from '../lib/tree'
import { useTabsStore } from '../store/tabsStore'
import { useVaultStore } from '../store/vaultStore'

/** Asks the page to open the picker for an existing diagram (see DiagramPicker). */
export const DIAGRAM_PICKER_EVENT = 'cb-diagram-picker'

export function openDiagramPicker(): void {
  window.dispatchEvent(new CustomEvent(DIAGRAM_PICKER_EVENT))
}

/** Puts a diagram block at the cursor. */
export function insertDiagramBlock(editor: Editor, id: string, title: string): void {
  editor.chain().focus().insertContent({ type: 'diagramBlock', attrs: { id, title } }).run()
}

/**
 * Makes a new diagram for this page and shows it in a block. The diagram goes in the project of
 * the diagram most recently added to the page, when that project is still live; otherwise in a
 * new project named after the page. The project is an ordinary one, with no link back to the page.
 * The diagram then opens in a new tab to be drawn.
 */
export async function newDiagramInPage(editor: Editor): Promise<void> {
  const noteId = editor.extensionManager.extensions.find((x) => x.name === 'diagramBlock')?.options
    .noteId as string | undefined
  if (!noteId) return
  const store = useVaultStore.getState()
  const tree = store.tree

  let projectId: string | null = null
  const blocks: string[] = []
  editor.state.doc.descendants((n) => {
    if (n.type.name === 'diagramBlock') blocks.push(n.attrs.id as string)
  })
  for (const id of blocks.reverse()) {
    const project = tree?.diagrams.find((d) => d.id === id)?.projectId
    if (project) {
      projectId = project
      break
    }
  }
  if (!projectId) {
    const pageTitle = (tree && findNote(tree.notes, noteId)?.title.trim()) || 'Untitled'
    projectId = await store.createItem('project')
    await window.api.project.update(projectId, { name: pageTitle })
  }
  const id = await store.createItem('diagram', projectId)
  const title = useVaultStore.getState().tree?.diagrams.find((d) => d.id === id)?.title ?? 'Diagram'
  insertDiagramBlock(editor, id, title)
  // The open page saves itself when it unmounts, so the block is written before the tab changes.
  const path = `/diagram/${id}`
  useTabsStore.getState().open(path)
  window.location.hash = `#${path}`
}
