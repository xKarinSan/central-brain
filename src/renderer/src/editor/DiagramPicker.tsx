import type { Editor } from '@tiptap/core'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { DiagramIcon } from '../components/Icons'
import { useVaultStore } from '../store/vaultStore'
import { DIAGRAM_PICKER_EVENT, insertDiagramBlock } from './diagramInPage'

/**
 * The list a page offers when the user adds an existing diagram: every live diagram, with the
 * project it is in, filtered by what is typed. Picking one only adds a block that refers to it;
 * nothing is moved or copied.
 */
export function DiagramPicker({ editor }: { editor: Editor }): React.JSX.Element | null {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const tree = useVaultStore((s) => s.tree)

  useEffect(() => {
    const show = (): void => {
      setQuery('')
      setOpen(true)
    }
    window.addEventListener(DIAGRAM_PICKER_EVENT, show)
    return () => window.removeEventListener(DIAGRAM_PICKER_EVENT, show)
  }, [])

  const rows = useMemo(() => {
    if (!tree) return []
    const projects = new Map<string, string>()
    const walk = (nodes: typeof tree.projects): void => {
      for (const p of nodes) {
        projects.set(p.id, p.title)
        walk(p.children)
      }
    }
    walk(tree.projects)
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    return tree.diagrams
      .map((d) => ({ ...d, project: d.projectId ? (projects.get(d.projectId) ?? '') : '' }))
      .filter((d) => words.every((w) => `${d.title} ${d.project}`.toLowerCase().includes(w)))
  }, [tree, query])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open])

  if (!open) return null
  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center bg-black/30 pt-[15vh]"
      onMouseDown={() => setOpen(false)}
    >
      <div
        role="dialog"
        aria-label="Add a diagram"
        className="w-[440px] rounded-lg border border-neutral-200 bg-white p-2 shadow-xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a diagram"
          className="mb-1 w-full rounded-md border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-blue-400"
        />
        <div className="max-h-[320px] overflow-y-auto">
          {rows.length === 0 && (
            <div className="px-3 py-4 text-sm text-neutral-500">No diagrams found</div>
          )}
          {rows.map((d) => (
            <button
              key={d.id}
              onClick={() => {
                setOpen(false)
                insertDiagramBlock(editor, d.id, d.title)
              }}
              className="flex w-full items-center gap-2.5 rounded-md px-3 py-1.5 text-left text-sm hover:bg-neutral-100"
            >
              <DiagramIcon className="h-4 w-4 shrink-0 text-violet-600" />
              <span className="min-w-0 flex-1 truncate">{d.title || 'Untitled'}</span>
              {d.project && <span className="truncate text-xs text-neutral-500">{d.project}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body
  )
}
