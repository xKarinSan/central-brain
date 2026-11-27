import { useEffect } from 'react'
import { NavLink, useMatch, useNavigate } from 'react-router-dom'
import type { NoteNode } from '@shared/api'
import { useVaultStore } from '../store/vaultStore'
import {
  ChevronIcon,
  DiagramIcon,
  FileIcon,
  HomeIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon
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
  addLabel
}: {
  label: string
  onAdd: () => void
  addLabel: string
}): React.JSX.Element {
  return (
    <div className="mt-4 flex items-center justify-between px-2 py-1">
      <span className="text-xs font-medium text-neutral-500">{label}</span>
      <button
        type="button"
        onClick={onAdd}
        aria-label={addLabel}
        title={addLabel}
        className="rounded p-0.5 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900"
      >
        <PlusIcon />
      </button>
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

export function Sidebar({ vaultPath }: { vaultPath: string }): React.JSX.Element {
  const navigate = useNavigate()
  const tree = useVaultStore((s) => s.tree)
  const createItem = useVaultStore((s) => s.createItem)
  const reveal = useVaultStore((s) => s.reveal)
  const noteId = useMatch('/note/:id')?.params.id

  // Keep the open note visible: expand its ancestors when the route or the tree changes.
  useEffect(() => {
    if (noteId) reveal(noteId)
  }, [noteId, tree, reveal])

  const add = async (type: 'note' | 'diagram'): Promise<void> => {
    const id = await createItem(type)
    navigate(type === 'note' ? `/note/${id}` : `/diagram/${id}`)
  }

  return (
    <aside className="flex h-full w-[260px] shrink-0 flex-col border-r border-neutral-200 bg-neutral-50">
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

        <SectionHeader label="Notes" onAdd={() => add('note')} addLabel="New note" />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ul aria-label="Notes">
            {tree?.notes.map((node) => (
              <NoteRow key={node.id} node={node} depth={0} />
            ))}
          </ul>

          <SectionHeader label="Diagrams" onAdd={() => add('diagram')} addLabel="New diagram" />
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
