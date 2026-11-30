import { useEffect, useState } from 'react'
import type { ArchivedFilter, ArchivedItem } from '@shared/api'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { DiagramIcon, FileIcon, FolderIcon, RestoreIcon } from '../components/Icons'
import { relativeTime } from '../lib/relativeTime'
import { useVaultStore } from '../store/vaultStore'

const TABS: { filter: ArchivedFilter; label: string }[] = [
  { filter: 'all', label: 'All' },
  { filter: 'notes', label: 'Notes' },
  { filter: 'diagrams', label: 'Diagrams' }
]

const subPages = (n: number): string => `${n} sub-page${n === 1 ? '' : 's'}`

/** "Was in X / Y · includes N sub-pages", "Top-level", or "Diagram · .excalidraw". */
function describe(item: ArchivedItem): string {
  if (item.type === 'diagram') return 'Diagram · .excalidraw'
  if (item.type === 'project') {
    const parts = ['Project']
    if (item.parentPath.length > 0) parts.push(`was in ${item.parentPath.join(' / ')}`)
    if (item.subPageCount > 0) parts.push(`includes ${item.subPageCount} more`)
    return parts.join(' · ')
  }
  const parts = [item.parentPath.length > 0 ? `Was in ${item.parentPath.join(' / ')}` : 'Top-level']
  if (item.subPageCount > 0) parts.push(`includes ${subPages(item.subPageCount)}`)
  return parts.join(' · ')
}

function purgeMessage(item: ArchivedItem): string {
  if (item.type === 'project')
    return "This removes the project and every diagram and project inside it from your device. It can't be undone."
  if (item.type === 'diagram')
    return "This removes the diagram from your device. It can't be undone."
  return item.subPageCount > 0
    ? `This removes the page and its ${subPages(item.subPageCount)} from your device. It can't be undone.`
    : "This removes the page from your device. It can't be undone."
}

const actionButton =
  'inline-flex items-center gap-1.5 rounded-md border px-3 py-1 text-sm hover:bg-white'

export function ArchivedPage(): React.JSX.Element {
  const tree = useVaultStore((s) => s.tree)
  const refresh = useVaultStore((s) => s.refresh)
  const [filter, setFilter] = useState<ArchivedFilter>('all')
  const [items, setItems] = useState<ArchivedItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<ArchivedItem | null>(null)
  const [busy, setBusy] = useState(false)

  // Refetch when the tab changes or the tree changes (restore, purge, trash elsewhere).
  useEffect(() => {
    let current = true
    window.api.vault
      .listArchived(filter)
      .then((rows) => {
        if (current) setItems(rows)
      })
      .catch((err: unknown) => {
        if (current) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      current = false
    }
  }, [filter, tree])

  const run = async (action: () => Promise<void>): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await action()
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const restore = (item: ArchivedItem): Promise<void> =>
    run(() => window.api.vault.restore(item.id))

  const purge = async (): Promise<void> => {
    if (!confirming) return
    const target = confirming
    await run(() => window.api.vault.purge(target.id))
    setConfirming(null)
  }

  return (
    <div className="mx-auto max-w-[900px] px-12 py-14">
      <h1 className="text-3xl font-semibold tracking-tight">Archived</h1>
      <p className="mt-1 text-neutral-500">
        Pages and diagrams you moved to trash. Contents are hidden here — restore an item to open
        it.
      </p>

      <div className="mt-6 flex gap-2" role="tablist" aria-label="Filter archived items">
        {TABS.map((tab) => (
          <button
            key={tab.filter}
            type="button"
            role="tab"
            aria-selected={filter === tab.filter}
            onClick={() => setFilter(tab.filter)}
            className={`rounded-md border px-3.5 py-1.5 text-sm ${
              filter === tab.filter
                ? 'border-neutral-900 bg-neutral-900 text-white'
                : 'border-neutral-300 text-neutral-700 hover:bg-neutral-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="mt-6 border-t border-neutral-200">
        <div className="grid grid-cols-[2rem_1fr_9rem_15rem] items-center gap-3 px-3 py-3 text-xs font-medium text-neutral-500">
          <span />
          <span>Name</span>
          <span>Deleted</span>
          <span />
        </div>

        {items && items.length === 0 && (
          <p className="px-3 py-10 text-center text-sm text-neutral-500">
            {filter === 'all' ? 'Nothing in Archived.' : `No archived ${filter}.`}
          </p>
        )}

        <ul>
          {items?.map((item) => (
            <li
              key={item.id}
              className="group grid grid-cols-[2rem_1fr_9rem_15rem] items-center gap-3 rounded-lg px-3 py-3 hover:bg-neutral-100 focus-within:bg-neutral-100"
            >
              <span className="text-neutral-500">
                {item.type === 'note' ? (
                  <FileIcon />
                ) : item.type === 'project' ? (
                  <FolderIcon />
                ) : (
                  <DiagramIcon />
                )}
              </span>
              <span className="min-w-0">
                <span
                  className="block truncate text-sm font-medium text-neutral-900"
                  title={item.title}
                >
                  {item.title}
                </span>
                <span className="block truncate text-xs text-neutral-500">{describe(item)}</span>
              </span>
              <span className="text-sm text-neutral-500">{relativeTime(item.deletedAt)}</span>
              <span className="flex justify-end gap-2 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => restore(item)}
                  className={`${actionButton} border-neutral-300 text-neutral-800`}
                >
                  <RestoreIcon />
                  Restore
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirming(item)}
                  className={`${actionButton} border-red-200 text-red-700`}
                >
                  Delete
                </button>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {confirming && (
        <ConfirmDialog
          title={`Permanently delete “${confirming.title}”?`}
          confirmLabel="Delete permanently"
          destructive
          busy={busy}
          onConfirm={purge}
          onCancel={() => setConfirming(null)}
        >
          {purgeMessage(confirming)}
        </ConfirmDialog>
      )}
    </div>
  )
}
