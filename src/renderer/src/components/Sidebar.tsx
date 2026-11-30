import { useEffect, useState } from 'react'
import { NavLink, useMatch } from 'react-router-dom'
import type { NoteNode } from '@shared/api'
import { useCreateAndOpen } from '../hooks/useCreateAndOpen'
import { useImportDiagram } from '../hooks/useImportDiagram'
import { moveBookmark, resolveBookmarks } from '../lib/bookmarks'
import { useVaultStore } from '../store/vaultStore'
import {
  ChevronIcon,
  DiagramIcon,
  FileIcon,
  HomeIcon,
  PlusIcon,
  SearchIcon,
  StarIcon,
  TrashIcon,
  UploadIcon
} from './Icons'

const rowBase =
  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-neutral-700 hover:bg-neutral-200/60'
const rowActive = 'bg-neutral-200/80 font-medium text-neutral-900'

function rowClass({ isActive }: { isActive: boolean }): string {
  return `${rowBase} ${isActive ? rowActive : ''}`
}

function SectionHeader({
  label,
  onAdd,
  addLabel,
  onImport,
  importLabel
}: {
  label: string
  onAdd: () => void
  addLabel: string
  onImport?: () => void
  importLabel?: string
}): React.JSX.Element {
  return (
    <div className="mt-4 flex items-center justify-between px-2 py-1">
      <span className="text-xs font-medium text-neutral-500">{label}</span>
      <span className="flex items-center gap-0.5">
        {onImport && (
          <button
            type="button"
            onClick={onImport}
            aria-label={importLabel}
            title={importLabel}
            className="rounded p-0.5 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900"
          >
            <UploadIcon />
          </button>
        )}
        <button
          type="button"
          onClick={onAdd}
          aria-label={addLabel}
          title={addLabel}
          className="rounded p-0.5 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900"
        >
          <PlusIcon />
        </button>
      </span>
    </div>
  )
}

function NoteRow({ node, depth }: { node: NoteNode; depth: number }): React.JSX.Element {
  const expanded = useVaultStore((s) => !!s.expanded[node.id])
  const toggle = useVaultStore((s) => s.toggleExpanded)
  const hasChildren = node.children.length > 0
  return (
    <li>
      <div className="flex items-center" style={{ paddingLeft: depth * 14 }}>
        <button
          type="button"
          onClick={() => toggle(node.id)}
          aria-label={expanded ? `Collapse ${node.title}` : `Expand ${node.title}`}
          aria-expanded={hasChildren ? expanded : undefined}
          tabIndex={hasChildren ? 0 : -1}
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-neutral-500 hover:bg-neutral-200 ${
            hasChildren ? '' : 'invisible'
          }`}
        >
          <ChevronIcon open={expanded} />
        </button>
        <NavLink to={`/note/${node.id}`} className={rowClass} title={node.title}>
          <FileIcon className="shrink-0 text-neutral-500" />
          <span className="truncate">{node.title}</span>
        </NavLink>
      </div>
      {hasChildren && expanded && (
        <ul>
          {node.children.map((child) => (
            <NoteRow key={child.id} node={child} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  )
}

/**
 * Bookmarked notes and diagrams, in the order the user chose. Drag a row to reorder; the star
 * button on a row removes the bookmark. Hidden while there are none.
 */
function BookmarksSection(): React.JSX.Element | null {
  const tree = useVaultStore((s) => s.tree)
  const ids = useVaultStore((s) => s.bookmarks)
  const setBookmarks = useVaultStore((s) => s.setBookmarks)
  const toggle = useVaultStore((s) => s.toggleBookmark)
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const rows = resolveBookmarks(tree, ids)
  if (rows.length === 0) return null

  const drop = (targetId: string): void => {
    if (dragging && dragging !== targetId) {
      // Dropping on a row below puts the item after it; on a row above, before it.
      const from = ids.indexOf(dragging)
      const to = ids.indexOf(targetId)
      const before = from < to ? (ids[to + 1] ?? null) : targetId
      void setBookmarks(moveBookmark(ids, dragging, before))
    }
    setDragging(null)
    setOver(null)
  }

  return (
    <>
      <div className="mt-4 px-2 py-1">
        <span className="text-xs font-medium text-neutral-500">Bookmarks</span>
      </div>
      <ul aria-label="Bookmarks" className="max-h-44 overflow-y-auto">
        {rows.map((row) => (
          <li
            key={row.id}
            draggable
            onDragStart={() => setDragging(row.id)}
            onDragEnd={() => {
              setDragging(null)
              setOver(null)
            }}
            onDragOver={(e) => {
              if (!dragging) return
              e.preventDefault()
              setOver(row.id)
            }}
            onDrop={(e) => {
              e.preventDefault()
              drop(row.id)
            }}
            className={`group relative rounded-md ${over === row.id && dragging !== row.id ? 'ring-2 ring-blue-300' : ''} ${dragging === row.id ? 'opacity-50' : ''}`}
          >
            <NavLink
              to={`/${row.type === 'note' ? 'note' : 'diagram'}/${row.id}`}
              className={rowClass}
              title={row.title}
              draggable={false}
            >
              {row.type === 'note' ? (
                <FileIcon className="shrink-0 text-neutral-500" />
              ) : (
                <DiagramIcon className="shrink-0 text-neutral-500" />
              )}
              <span className="truncate pr-5">{row.title}</span>
            </NavLink>
            <button
              type="button"
              aria-label={`Remove bookmark ${row.title}`}
              title="Remove bookmark"
              onClick={() => void toggle(row.id)}
              className="absolute top-1/2 right-1.5 hidden -translate-y-1/2 rounded p-0.5 text-amber-500 group-hover:block hover:bg-neutral-200"
            >
              <StarIcon filled />
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

export function Sidebar({ vaultPath }: { vaultPath: string }): React.JSX.Element {
  const add = useCreateAndOpen()
  const importDiagram = useImportDiagram()
  const tree = useVaultStore((s) => s.tree)
  const reveal = useVaultStore((s) => s.reveal)
  const noteId = useMatch('/note/:id')?.params.id

  // Keep the open note visible: expand its ancestors when the route or the tree changes.
  useEffect(() => {
    if (noteId) reveal(noteId)
  }, [noteId, tree, reveal])

  return (
    <aside className="flex h-full w-[200px] shrink-0 min-[700px]:w-[260px] flex-col border-r border-neutral-200 bg-neutral-50">
      <header className="flex items-center gap-2.5 px-4 pt-4 pb-2">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-neutral-900 text-xs font-bold text-white">
          C
        </div>
        <div className="min-w-0 leading-tight">
          <div className="text-sm font-semibold text-neutral-900">Central Brain</div>
          <div className="truncate text-[11px] text-neutral-500" title={vaultPath}>
            Local vault · {vaultPath}
          </div>
        </div>
      </header>

      <nav aria-label="Sidebar" className="flex min-h-0 flex-1 flex-col px-2 pb-2">
        {/* Search is a stub until the search feature exists. */}
        <button
          type="button"
          disabled
          title="Search is coming soon"
          className={`${rowBase} mt-1 cursor-default justify-between text-neutral-500 hover:bg-transparent`}
        >
          <span className="flex items-center gap-2">
            <SearchIcon />
            Search
          </span>
          <kbd className="font-sans text-[11px]">Ctrl K</kbd>
        </button>

        <NavLink to="/" end className={rowClass}>
          <HomeIcon className="shrink-0 text-neutral-500" />
          Home
        </NavLink>

        <BookmarksSection />

        <SectionHeader label="Notes" onAdd={() => add('note')} addLabel="New note" />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ul aria-label="Notes">
            {tree?.notes.map((node) => (
              <NoteRow key={node.id} node={node} depth={0} />
            ))}
          </ul>

          <SectionHeader
            label="Diagrams"
            onAdd={() => add('diagram')}
            addLabel="New diagram"
            onImport={() => importDiagram()}
            importLabel="Import Excalidraw file"
          />
          <ul aria-label="Diagrams">
            {tree?.diagrams.map((d) => (
              <li key={d.id}>
                <NavLink to={`/diagram/${d.id}`} className={rowClass} title={d.title}>
                  <DiagramIcon className="shrink-0 text-neutral-500" />
                  <span className="truncate">{d.title}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </div>

        <NavLink to="/archived" className={rowClass}>
          <TrashIcon className="shrink-0 text-neutral-500" />
          <span className="flex-1">Archived</span>
          {!!tree?.archivedCount && (
            <span className="text-xs text-neutral-500">{tree.archivedCount}</span>
          )}
        </NavLink>
      </nav>
    </aside>
  )
}
