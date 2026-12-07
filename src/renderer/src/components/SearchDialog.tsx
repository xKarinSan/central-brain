import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import type { SearchHit, SearchResults } from '@shared/api'
import { MAX_SEARCH_QUERY } from '@shared/api'
import { useTabActions } from '../hooks/useTabs'
import { relativeTime } from '../lib/relativeTime'
import { flatHits, highlight, hitRoute, searchTerms } from '../lib/search'
import { useLayoutStore } from '../store/layoutStore'
import { DiagramIcon, FileIcon, FolderIcon, SearchIcon } from './Icons'

/** Wait this long after the last key before searching, so fast typing sends one request. */
const DEBOUNCE_MS = 120

function Marked({ text, terms }: { text: string; terms: string[] }): React.JSX.Element {
  return (
    <>
      {highlight(text, terms).map((s, i) =>
        s.match ? (
          <mark key={i} className="rounded-sm bg-yellow-200 text-inherit">
            {s.text}
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        )
      )}
    </>
  )
}

const TYPE_ICON: Record<SearchHit['type'], React.JSX.Element> = {
  note: <FileIcon className="shrink-0 text-blue-600" />,
  diagram: <DiagramIcon className="shrink-0 text-violet-600" />,
  project: <FolderIcon className="shrink-0 text-amber-700" />
}

function HitRow({
  hit,
  terms,
  active,
  onHover,
  onOpen
}: {
  hit: SearchHit
  terms: string[]
  active: boolean
  onHover: () => void
  onOpen: (newTab: boolean) => void
}): React.JSX.Element {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [active])
  const where = hit.type === 'project' ? ['Project', ...hit.path] : hit.path
  return (
    <button
      ref={ref}
      type="button"
      role="option"
      aria-selected={active}
      onMouseMove={onHover}
      onClick={(e) => onOpen(e.ctrlKey || e.metaKey)}
      className={`flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left ${active ? 'bg-neutral-100' : ''}`}
    >
      <span className="mt-0.5">{TYPE_ICON[hit.type]}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-neutral-900">
          <Marked text={hit.title || 'Untitled'} terms={terms} />
        </span>
        {where.length > 0 && (
          <span className="block truncate text-xs text-neutral-500">
            <Marked text={where.join(' / ')} terms={terms} />
          </span>
        )}
        {hit.snippet && (
          <span className="mt-0.5 line-clamp-2 block text-xs text-neutral-600">
            <Marked text={hit.snippet} terms={terms} />
          </span>
        )}
      </span>
      <span className="mt-0.5 shrink-0 text-xs text-neutral-500">
        {relativeTime(hit.lastUpdatedAt)}
      </span>
    </button>
  )
}

function Group({
  title,
  hits,
  offset,
  ...row
}: {
  title: string
  hits: SearchHit[]
  offset: number
  terms: string[]
  activeIndex: number
  setActive: (i: number) => void
  open: (hit: SearchHit, newTab: boolean) => void
}): React.JSX.Element | null {
  if (hits.length === 0) return null
  return (
    <section aria-label={title} className="py-1">
      <h2 className="px-3 pb-1 pt-2 text-xs font-semibold text-neutral-500">
        {title} <span className="font-normal">· {hits.length}</span>
      </h2>
      {hits.map((hit, i) => (
        <HitRow
          key={hit.id}
          hit={hit}
          terms={row.terms}
          active={row.activeIndex === offset + i}
          onHover={() => row.setActive(offset + i)}
          onOpen={(newTab) => row.open(hit, newTab)}
        />
      ))}
    </section>
  )
}

/**
 * Search across the vault, as you type. Notes come first, then diagrams and projects; each group
 * is sorted by last modified. Arrow keys move, Enter opens, Esc or a click outside closes.
 */
export function SearchDialog(): React.JSX.Element | null {
  const open = useLayoutStore((s) => s.searchOpen)
  const setOpen = useLayoutStore((s) => s.setSearchOpen)
  if (!open) return null
  return <SearchPanel onClose={() => setOpen(false)} />
}

function SearchPanel({ onClose }: { onClose: () => void }): React.JSX.Element {
  const navigate = useNavigate()
  const { openInNewTab } = useTabActions()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResults | null>(null)
  const [failed, setFailed] = useState(false)
  const [active, setActive] = useState(0)
  const latest = useRef(0)

  // Search as you type. Only the newest request's answer is shown, so a slow, older search can
  // never replace the results for what is typed now.
  useEffect(() => {
    const request = ++latest.current
    const timer = setTimeout(
      () => {
        window.api.vault.search(query).then(
          (r) => {
            if (request !== latest.current) return
            setResults(r)
            setFailed(false)
            setActive(0)
          },
          () => request === latest.current && setFailed(true)
        )
      },
      query === '' ? 0 : DEBOUNCE_MS
    )
    return () => clearTimeout(timer)
  }, [query])

  const hits = flatHits(results)
  const terms = searchTerms(results?.query ?? '')

  const openHit = (hit: SearchHit, newTab = false): void => {
    onClose()
    if (newTab) openInNewTab(hitRoute(hit))
    else navigate(hitRoute(hit))
  }

  // Esc closes from anywhere in the dialog; captured first so the page under it does not act.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (hits.length === 0) return
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((i) => (i + step + hits.length) % hits.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const hit = hits[active]
      if (hit) openHit(hit, e.ctrlKey || e.metaKey)
    }
  }

  const searching = results === null || results.query !== query
  const row = { terms, activeIndex: active, setActive, open: openHit }

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-start justify-center bg-black/30 px-4 pt-[12vh]"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-label="Search"
        className="flex max-h-[70vh] w-full max-w-[640px] flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-neutral-200 px-4">
          <SearchIcon className="h-4 w-4 shrink-0 text-neutral-500" />
          <input
            autoFocus
            type="text"
            role="combobox"
            aria-label="Search notes and diagrams"
            aria-expanded={hits.length > 0}
            aria-controls="search-results"
            value={query}
            maxLength={MAX_SEARCH_QUERY}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onInputKey}
            placeholder="Search notes and diagrams…"
            className="h-12 min-w-0 flex-1 bg-transparent text-[15px] text-neutral-900 outline-none placeholder:text-neutral-400"
          />
          <kbd className="rounded border border-neutral-200 px-1.5 py-0.5 text-[11px] text-neutral-500">
            Esc
          </kbd>
        </div>

        <div
          id="search-results"
          role="listbox"
          aria-label="Results"
          className="overflow-y-auto p-2"
        >
          {failed ? (
            <p className="px-3 py-6 text-center text-sm text-red-600">Search failed. Try again.</p>
          ) : results && hits.length === 0 && !searching ? (
            <p className="px-3 py-6 text-center text-sm text-neutral-500">
              {query.trim()
                ? `No notes or diagrams match “${query.trim()}”.`
                : 'No notes or diagrams yet.'}
            </p>
          ) : (
            results && (
              <>
                {query.trim() === '' && (
                  <p className="px-3 pt-1 text-xs text-neutral-500">Recently edited</p>
                )}
                <Group title="Notes" hits={results.notes} offset={0} {...row} />
                <Group
                  title="Diagrams and projects"
                  hits={results.diagrams}
                  offset={results.notes.length}
                  {...row}
                />
              </>
            )
          )}
        </div>

        <div className="flex items-center gap-4 border-t border-neutral-200 px-4 py-2 text-[11px] text-neutral-500">
          <span>↑ ↓ to move</span>
          <span>Enter to open</span>
          <span>Ctrl Enter in a new tab</span>
          <span className="ml-auto">Each group sorted by last modified</span>
        </div>
      </div>
    </div>,
    document.body
  )
}
