import { McpSettingsDialog } from './McpSettingsDialog'
import { useEffect, useState } from 'react'
import { NavLink, useMatch } from 'react-router-dom'
import type { DiagramItem, NoteNode, ProjectNode } from '@shared/api'
import { MoveDialogProvider } from './MoveDialog'
import { NewProjectDialog } from './NewProjectDialog'
import { RowMenu } from './RowMenu'
import { dragProps, useDropTarget } from '../hooks/useDragMove'
import { useCreateAndOpen } from '../hooks/useCreateAndOpen'
import { useNewTabLinkProps, useTabActions } from '../hooks/useTabs'
import { ImportDiagramMenu } from './ImportDiagramMenu'
import { moveBookmark, resolveBookmarks } from '../lib/bookmarks'
import type { DropTarget } from '../lib/move'
import { isSandbox } from '../lib/sandbox'
import { SidebarFeedbackButton } from './SandboxBanner'
import { SidebarResizeHandle } from './SidebarResizeHandle'
import { UpdateButton } from './UpdateButton'
import { clampSidebarWidth, useLayoutStore } from '../store/layoutStore'
import { newBrowserPath } from '../store/tabsStore'
import { useVaultStore } from '../store/vaultStore'
import {
  AppLogo,
  ChevronIcon,
  DiagramIcon,
  FileIcon,
  FolderIcon,
  FolderPlusIcon,
  GlobeIcon,
  HomeIcon,
  MoonIcon,
  PlusIcon,
  SearchIcon,
  SidebarIcon,
  StarIcon,
  SunIcon,
  TrashIcon,
  UploadIcon
} from './Icons'

const rowBase =
  'flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm text-neutral-700 hover:bg-neutral-200/60'
const rowActive = 'bg-neutral-200/80 font-medium text-neutral-900'

function rowClass({ isActive }: { isActive: boolean }): string {
  return `${rowBase} ${isActive ? rowActive : ''}`
}

function SectionHeader({
  label,
  onAdd,
  addLabel,
  showImport,
  importLabel,
  onAddProject,
  addProjectLabel,
  dropTarget
}: {
  label: string
  onAdd: () => void
  addLabel: string
  /** Shows the import button (files or a folder). */
  showImport?: boolean
  importLabel?: string
  onAddProject?: () => void
  addProjectLabel?: string
  /** Where an item dropped on the header goes (the top level of this section). */
  dropTarget?: DropTarget
}): React.JSX.Element {
  const drop = useDropTarget(dropTarget ?? null)
  return (
    <div
      className={`mt-4 flex items-center justify-between px-2 py-1 ${drop.over ? dropRing : ''}`}
      {...drop.props}
    >
      <span className="text-xs font-medium text-neutral-500">{label}</span>
      <span className="flex items-center gap-0.5">
        {showImport && (
          <ImportDiagramMenu
            label={importLabel ?? 'Import'}
            className="rounded p-0.5 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900"
          >
            <UploadIcon />
          </ImportDiagramMenu>
        )}
        {onAddProject && (
          <button
            type="button"
            onClick={onAddProject}
            aria-label={addProjectLabel}
            title={addProjectLabel}
            className="rounded p-0.5 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900"
          >
            <FolderPlusIcon />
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

const dropRing = 'rounded-md bg-violet-100/70 ring-2 ring-violet-400'

function DiagramRow({
  diagram,
  depth
}: {
  diagram: DiagramItem
  depth: number
}): React.JSX.Element {
  const linkProps = useNewTabLinkProps()
  return (
    <li>
      <div
        className="group relative flex items-center"
        style={{ paddingLeft: depth * 14 + 20 }}
        {...dragProps({ id: diagram.id, kind: 'diagram' })}
      >
        <NavLink
          to={`/diagram/${diagram.id}`}
          className={rowClass}
          title={diagram.title}
          draggable={false}
          {...linkProps(`/diagram/${diagram.id}`)}
        >
          <DiagramIcon className="shrink-0 text-neutral-500" />
          <span className="truncate">{diagram.title}</span>
        </NavLink>
        <RowMenu item={{ id: diagram.id, kind: 'diagram' }} title={diagram.title} />
      </div>
    </li>
  )
}

/**
 * A project: opens its page, folds open to its sub-projects and diagrams, adds a diagram to it.
 * It can be dragged under another project, and diagrams and projects can be dropped onto it.
 */
function ProjectRow({
  node,
  depth,
  onNewDiagram
}: {
  node: ProjectNode
  depth: number
  onNewDiagram: (projectId: string) => void
}): React.JSX.Element {
  const expanded = useVaultStore((s) => !!s.expanded[node.id])
  const toggle = useVaultStore((s) => s.toggleExpanded)
  const hasChildren = node.children.length > 0 || node.diagrams.length > 0
  const drop = useDropTarget({ kind: 'project', id: node.id })
  const linkProps = useNewTabLinkProps()
  return (
    <li>
      <div
        className={`group relative flex items-center ${drop.over ? dropRing : ''}`}
        style={{ paddingLeft: depth * 14 }}
        {...dragProps({ id: node.id, kind: 'project' })}
        {...drop.props}
      >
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
        <NavLink
          to={`/project/${node.id}`}
          className={rowClass}
          title={node.title}
          draggable={false}
          {...linkProps(`/project/${node.id}`)}
        >
          <FolderIcon className="shrink-0 text-neutral-500" />
          <span className="truncate">{node.title}</span>
        </NavLink>
        <RowMenu
          item={{ id: node.id, kind: 'project' }}
          title={node.title}
          extra={
            <button
              type="button"
              onClick={() => onNewDiagram(node.id)}
              aria-label={`New diagram in ${node.title}`}
              title="New diagram in this project"
              className="shrink-0 rounded p-0.5 text-neutral-500 hover:bg-neutral-300 hover:text-neutral-900"
            >
              <PlusIcon />
            </button>
          }
        />
      </div>
      {hasChildren && expanded && (
        <ul>
          {node.children.map((child) => (
            <ProjectRow key={child.id} node={child} depth={depth + 1} onNewDiagram={onNewDiagram} />
          ))}
          {node.diagrams.map((d) => (
            <DiagramRow key={d.id} diagram={d} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  )
}

/** A note. Drag it onto another note to make it that note's child page. */
function NoteRow({ node, depth }: { node: NoteNode; depth: number }): React.JSX.Element {
  const expanded = useVaultStore((s) => !!s.expanded[node.id])
  const toggle = useVaultStore((s) => s.toggleExpanded)
  const hasChildren = node.children.length > 0
  const drop = useDropTarget({ kind: 'note', id: node.id })
  const fresh = useVaultStore((s) => s.justCreated === node.id)
  const linkProps = useNewTabLinkProps()
  return (
    <li>
      <div
        className={`group relative flex items-center ${drop.over ? dropRing : ''} ${fresh ? 'row-enter' : ''}`}
        style={{ paddingLeft: depth * 14 }}
        {...dragProps({ id: node.id, kind: 'note' })}
        {...drop.props}
      >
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
        <NavLink
          to={`/note/${node.id}`}
          className={rowClass}
          title={node.title}
          draggable={false}
          {...linkProps(`/note/${node.id}`)}
        >
          <FileIcon className="shrink-0 text-neutral-500" />
          <span className="truncate">{node.title}</span>
        </NavLink>
        <RowMenu item={{ id: node.id, kind: 'note' }} title={node.title} />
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
  const linkProps = useNewTabLinkProps()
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
              {...linkProps(`/${row.type === 'note' ? 'note' : 'diagram'}/${row.id}`)}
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

/** Switches between dark and light mode. The icon shows the mode a click switches to. */
function ThemeToggle({ className }: { className: string }): React.JSX.Element {
  const theme = useLayoutStore((s) => s.theme)
  const toggleTheme = useLayoutStore((s) => s.toggleTheme)
  const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={className}
    >
      {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
    </button>
  )
}

export function Sidebar({ vaultPath }: { vaultPath: string }): React.JSX.Element {
  const add = useCreateAndOpen()
  const tree = useVaultStore((s) => s.tree)
  const reveal = useVaultStore((s) => s.reveal)
  const revealProjects = useVaultStore((s) => s.revealProjects)
  const noteId = useMatch('/note/:id')?.params.id
  const diagramId = useMatch('/diagram/:id')?.params.id
  const projectId = useMatch('/project/:id')?.params.id
  const [newProject, setNewProject] = useState(false)
  const [claude, setClaude] = useState(false)
  const open = useLayoutStore((s) => s.sidebarOpen)
  const toggleSidebar = useLayoutStore((s) => s.toggleSidebar)
  const setSearchOpen = useLayoutStore((s) => s.setSearchOpen)
  const sidebarWidth = useLayoutStore((s) => s.sidebarWidth)
  const linkProps = useNewTabLinkProps()
  const { openInNewTab } = useTabActions()

  // Keep the open note visible: expand its ancestors when the route or the tree changes.
  useEffect(() => {
    if (noteId) reveal(noteId)
  }, [noteId, tree, reveal])

  // Same for an open diagram or project: open the projects around it.
  useEffect(() => {
    const open = diagramId ?? projectId
    if (open) revealProjects(open)
  }, [diagramId, projectId, tree, revealProjects])

  // Folded away: a slim strip with only the button to bring it back.
  if (!open) {
    return (
      <aside
        aria-label="Sidebar (collapsed)"
        className="flex h-full w-11 shrink-0 flex-col items-center border-r border-neutral-200 bg-neutral-50 pt-4"
      >
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label="Expand sidebar"
          title="Expand sidebar (Ctrl+\)"
          className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900"
        >
          <SidebarIcon />
        </button>
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          aria-label="Search"
          aria-haspopup="dialog"
          title="Search notes and diagrams (Ctrl+K)"
          className="mt-1 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900"
        >
          <SearchIcon />
        </button>
        <button
          type="button"
          onClick={() => openInNewTab(newBrowserPath())}
          aria-label="Browser"
          title="Open a browser tab to capture from a website"
          className="mt-1 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900"
        >
          <GlobeIcon />
        </button>
        <ThemeToggle className="mt-1rounded-md p-1.5 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900" />
      </aside>
    )
  }

  return (
    <MoveDialogProvider>
      {claude && <McpSettingsDialog onClose={() => setClaude(false)} />}
      <aside
        style={{ width: clampSidebarWidth(sidebarWidth, window.innerWidth) }}
        className="relative flex h-full shrink-0 flex-col border-r border-neutral-200 bg-neutral-50"
      >
        <SidebarResizeHandle />
        <header className="flex items-center gap-2.5 px-4 pt-4 pb-2">
          <AppLogo className="shrink-0" />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="text-sm font-semibold text-neutral-900">Central Brain</div>
            <div className="truncate text-[11px] text-neutral-500" title={vaultPath}>
              {isSandbox ? 'Saved in your browser' : `Local vault · ${vaultPath}`}
            </div>
          </div>
          {!isSandbox && (
            <button
              type="button"
              onClick={() => setClaude(true)}
              aria-label="Claude connection"
              aria-haspopup="dialog"
              title="Claude connection (MCP server)"
              className="shrink-0 rounded-md px-1 text-xs font-semibold text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900"
            >
              MCP
            </button>
          )}
          <ThemeToggle className="shrink-0 rounded-md p-1 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900" />
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label="Collapse sidebar"
            title="Collapse sidebar (Ctrl+\)"
            className="shrink-0 rounded-md p-1 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900"
          >
            <SidebarIcon />
          </button>
        </header>

        <nav aria-label="Sidebar" className="flex min-h-0 flex-1 flex-col px-2 pb-2">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-haspopup="dialog"
            title="Search notes and diagrams (Ctrl+K)"
            className={`${rowBase} mt-1 justify-between text-neutral-600`}
          >
            <span className="flex items-center gap-2">
              <SearchIcon />
              Search
            </span>
            <kbd className="font-sans text-[11px]">Ctrl K</kbd>
          </button>

          <NavLink to="/" end className={rowClass} {...linkProps('/')}>
            <HomeIcon className="shrink-0 text-neutral-500" />
            Home
          </NavLink>

          <button
            type="button"
            onClick={() => openInNewTab(newBrowserPath())}
            title="Open a browser tab to capture content from a website"
            className={`${rowBase} text-neutral-700`}
          >
            <GlobeIcon className="shrink-0 text-neutral-500" />
            Browser
          </button>

          <BookmarksSection />

          <SectionHeader
            label="Notes"
            onAdd={() => add('note')}
            addLabel="New note"
            dropTarget={{ kind: 'notes-root' }}
          />
          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
            <ul aria-label="Notes">
              {tree?.notes.map((node) => (
                <NoteRow key={node.id} node={node} depth={0} />
              ))}
            </ul>

            <SectionHeader
              label="Diagrams"
              onAdd={() => add('diagram')}
              addLabel="New diagram"
              showImport
              importLabel="Import Excalidraw files or a folder"
              onAddProject={() => setNewProject(true)}
              addProjectLabel="New project"
              dropTarget={{ kind: 'projects-root' }}
            />
            <ul aria-label="Diagrams">
              {tree?.projects.map((p) => (
                <ProjectRow
                  key={p.id}
                  node={p}
                  depth={0}
                  onNewDiagram={(projectId) => void add('diagram', projectId)}
                />
              ))}
              {/* diagrams that are not filed in a project yet (until the app is next opened) */}
              {tree?.diagrams
                .filter((d) => d.projectId === null)
                .map((d) => (
                  <DiagramRow key={d.id} diagram={d} depth={-1} />
                ))}
            </ul>
          </div>

          <NavLink to="/archived" className={rowClass} {...linkProps('/archived')}>
            <TrashIcon className="shrink-0 text-neutral-500" />
            <span className="flex-1">Archived</span>
            {!!tree?.archivedCount && (
              <span className="text-xs text-neutral-500">{tree.archivedCount}</span>
            )}
          </NavLink>
        </nav>
        <UpdateButton />
        {isSandbox && <SidebarFeedbackButton />}
        {newProject && <NewProjectDialog onClose={() => setNewProject(false)} />}
      </aside>
    </MoveDialogProvider>
  )
}
