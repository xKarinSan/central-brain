import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { ProjectContent } from '@shared/api'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { CopyLinkButton } from '../components/CopyLinkButton'
import { ExportDialog, type ExportOption } from '../components/ExportDialog'
import { DiagramIcon, FolderIcon, FolderPlusIcon, PlusIcon, TrashIcon } from '../components/Icons'
import { MAX_DESCRIPTION, NewProjectDialog } from '../components/NewProjectDialog'
import { useCreateAndOpen } from '../hooks/useCreateAndOpen'
import { useItemActions } from '../hooks/useItemActions'
import { useNewTabLinkProps } from '../hooks/useTabs'
import { isSandbox } from '../lib/sandbox'
import { findProject } from '../lib/tree'
import { useTabsStore } from '../store/tabsStore'
import { useVaultStore } from '../store/vaultStore'

type ProjectExport = 'all' | 'own'

const PDF_ALL: ExportOption<ProjectExport> = {
  format: 'all',
  name: 'PDF with sub-projects',
  detail: 'A page per diagram: the project, then each sub-project',
  badge: 'PDF',
  badgeClass: 'bg-red-50 text-red-700'
}
const PDF_OWN: ExportOption<ProjectExport> = {
  ...PDF_ALL,
  format: 'own',
  name: 'PDF of this project only',
  detail: 'A page per diagram directly in this project'
}

/** Quiet time after the last keystroke before the project is saved. */
const AUTOSAVE_MS = 600

export function ProjectPage(): React.JSX.Element {
  const { id = '' } = useParams()
  // Tagged with the id it was loaded for, so navigating shows nothing stale and needs no reset.
  const [loaded, setLoaded] = useState<{ id: string; project: ProjectContent | null } | null>(null)

  useEffect(() => {
    let live = true
    window.api.project
      .read(id)
      .then((project) => live && setLoaded({ id, project }))
      .catch(() => live && setLoaded({ id, project: null }))
    return () => {
      live = false
    }
  }, [id])

  if (loaded?.id !== id) return <div />
  if (!loaded.project)
    return <div className="px-24 py-14 text-neutral-500">This project could not be found.</div>
  return <ProjectView key={id} project={loaded.project} />
}

function ProjectView({ project }: { project: ProjectContent }): React.JSX.Element {
  const navigate = useNavigate()
  const id = project.id
  const tree = useVaultStore((s) => s.tree)
  const refresh = useVaultStore((s) => s.refresh)
  const createAndOpen = useCreateAndOpen()
  const { duplicate } = useItemActions()
  const linkProps = useNewTabLinkProps()
  const node = tree ? findProject(tree.projects, id) : null

  const [name, setName] = useState(project.name)
  const [description, setDescription] = useState(project.description)
  const [status, setStatus] = useState<'saved' | 'dirty' | 'error'>('saved')
  const [newSub, setNewSub] = useState(false)
  const [confirmTrash, setConfirmTrash] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)

  const pending = useRef<{ name?: string; description?: string }>({})
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const flush = useCallback(async (): Promise<void> => {
    clearTimeout(timer.current)
    const changes = pending.current
    if (changes.name === undefined && changes.description === undefined) return
    pending.current = {}
    try {
      await window.api.project.update(id, changes)
      setStatus('saved')
      if (changes.name !== undefined) void refresh()
    } catch {
      pending.current = { ...changes, ...pending.current }
      setStatus('error')
    }
  }, [id, refresh])

  // Save what is pending when leaving the page or closing the window.
  useEffect(() => {
    const onUnload = (): void => void flush()
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      void flush()
    }
  }, [flush])

  const change = (changes: { name?: string; description?: string }): void => {
    pending.current = { ...pending.current, ...changes }
    setStatus('dirty')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), AUTOSAVE_MS)
  }

  const moveToTrash = async (): Promise<void> => {
    clearTimeout(timer.current)
    pending.current = {}
    await window.api.vault.trash(id)
    await refresh()
    useTabsStore.getState().closeFor(`/project/${id}`)
    navigate('/')
  }

  const runExport = async (scope: ProjectExport): Promise<void> => {
    setExportOpen(false)
    await flush()
    setNotice({ text: 'Preparing the PDF...', error: false })
    try {
      const result = await window.api.project.exportPdf(id, scope === 'all')
      setNotice(
        result.status === 'saved' ? { text: `Exported ${result.fileName}`, error: false } : null
      )
    } catch (err) {
      const nothing = err instanceof Error && /no diagrams/.test(err.message)
      setNotice({
        text: nothing ? 'This project has no diagrams to export' : 'Export failed',
        error: true
      })
    }
    setTimeout(() => setNotice((n) => (n?.text === 'Preparing the PDF...' ? n : null)), 5000)
  }

  const diagrams = node?.diagrams ?? []
  const children = node?.children ?? []
  const row =
    'flex items-center gap-2.5 rounded-lg border border-neutral-200 bg-white px-4 py-3 text-sm hover:bg-neutral-50'

  return (
    <div className="mx-auto max-w-[820px] px-10 py-12">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-center gap-2 text-sm text-neutral-500">
            <FolderIcon /> Project
            <span role="status" className={status === 'error' ? 'text-red-600' : ''}>
              ·{' '}
              {status === 'saved'
                ? 'Saved'
                : status === 'dirty'
                  ? 'Unsaved changes'
                  : 'Save failed'}
            </span>
          </div>
          <input
            value={name}
            aria-label="Project name"
            placeholder="Project name"
            maxLength={120}
            onChange={(e) => {
              setName(e.target.value)
              if (e.target.value.trim() !== '') change({ name: e.target.value })
            }}
            onBlur={() => {
              if (name.trim() === '') {
                setName(project.name)
              }
              void flush()
            }}
            className="w-full bg-transparent font-display text-4xl outline-none placeholder:text-neutral-300"
          />
        </div>
        <button
          type="button"
          onClick={() => setConfirmTrash(true)}
          className="flex shrink-0 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-800 shadow-sm hover:bg-neutral-50"
        >
          <TrashIcon /> Move to trash
        </button>
      </div>

      <label className="mt-6 block text-sm font-medium text-neutral-700">
        Description <span className="font-normal text-neutral-500">(optional)</span>
        <textarea
          value={description}
          rows={4}
          maxLength={MAX_DESCRIPTION}
          placeholder="What is this project for?"
          onChange={(e) => {
            setDescription(e.target.value)
            change({ description: e.target.value })
          }}
          onBlur={() => void flush()}
          className="mt-1.5 w-full resize-y rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm font-normal outline-none focus:border-violet-400"
        />
      </label>

      <div className="mt-8 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void createAndOpen('diagram', id)}
          className="flex items-center gap-2 rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700"
        >
          <PlusIcon /> New diagram
        </button>
        <button
          type="button"
          onClick={() => setNewSub(true)}
          className="flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-4 py-2 text-sm hover:bg-neutral-50"
        >
          <FolderPlusIcon /> New sub-project
        </button>
        <button
          type="button"
          onClick={() => void flush().then(() => duplicate({ id, kind: 'project' }))}
          className="rounded-lg border border-neutral-200 bg-white px-4 py-2 text-sm hover:bg-neutral-50"
        >
          Duplicate
        </button>
        <CopyLinkButton
          type="project"
          id={id}
          className="rounded-lg border border-neutral-200 bg-white px-4 py-2 text-sm hover:bg-neutral-50"
        />
        <button
          type="button"
          onClick={() => setExportOpen(true)}
          className="rounded-lg border border-neutral-200 bg-white px-4 py-2 text-sm hover:bg-neutral-50"
        >
          Export PDF
        </button>
        {notice && (
          <span
            role="status"
            className={`self-center text-sm ${notice.error ? 'text-red-600' : 'text-neutral-500'}`}
          >
            {notice.text}
          </span>
        )}
      </div>

      <h2 className="mt-8 mb-3 text-sm font-semibold text-neutral-800">Inside this project</h2>
      {diagrams.length === 0 && children.length === 0 ? (
        <p className="text-sm text-neutral-500">Nothing here yet.</p>
      ) : (
        <ul className="space-y-2">
          {children.map((child) => (
            <li key={child.id}>
              <Link
                to={`/project/${child.id}`}
                className={row}
                {...linkProps(`/project/${child.id}`)}
              >
                <FolderIcon className="text-neutral-500" />
                <span className="truncate">{child.title}</span>
              </Link>
            </li>
          ))}
          {diagrams.map((d) => (
            <li key={d.id}>
              <Link to={`/diagram/${d.id}`} className={row} {...linkProps(`/diagram/${d.id}`)}>
                <DiagramIcon className="text-neutral-500" />
                <span className="truncate">{d.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {exportOpen && (
        <ExportDialog<ProjectExport>
          title={name.trim() || project.name}
          options={
            children.length > 0
              ? [PDF_ALL, PDF_OWN]
              : [
                  {
                    ...PDF_OWN,
                    name: 'PDF',
                    detail: isSandbox
                      ? 'Opens your browser’s print dialog: choose Save as PDF'
                      : 'A page per diagram'
                  }
                ]
          }
          onChoose={(scope) => void runExport(scope)}
          onClose={() => setExportOpen(false)}
        />
      )}
      {newSub && <NewProjectDialog parentId={id} onClose={() => setNewSub(false)} />}
      {confirmTrash && (
        <ConfirmDialog
          title={`Move “${name.trim() || project.name}” to trash?`}
          confirmLabel="Move to trash"
          destructive
          onConfirm={() => void moveToTrash()}
          onCancel={() => setConfirmTrash(false)}
        >
          The project and everything inside it go to Archived, where you can restore them.
        </ConfirmDialog>
      )}
    </div>
  )
}
