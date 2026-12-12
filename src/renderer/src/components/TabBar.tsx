import { useEffect, useRef, useState } from 'react'
import { useTabActions } from '../hooks/useTabs'
import { useBrowserStore } from '../store/browserStore'
import { parseTabPath, tabTitle, useTabsStore } from '../store/tabsStore'
import { useVaultStore } from '../store/vaultStore'
import {
  CloseIcon,
  DiagramIcon,
  FileIcon,
  FolderIcon,
  GlobeIcon,
  HomeIcon,
  PlusIcon,
  TrashIcon
} from './Icons'

const ICONS = {
  home: HomeIcon,
  archived: TrashIcon,
  note: FileIcon,
  diagram: DiagramIcon,
  project: FolderIcon,
  browser: GlobeIcon,
  other: FileIcon
} as const

/**
 * The open tabs, above the page. Click to show one, middle-click or × to close, drag to reorder,
 * + for a new Home tab. Each tab is a route, so only the shown tab's page is mounted.
 */
export function TabBar(): React.JSX.Element {
  const tabs = useTabsStore((s) => s.tabs)
  const activeId = useTabsStore((s) => s.activeId)
  const move = useTabsStore((s) => s.move)
  const tree = useVaultStore((s) => s.tree)
  const browserTabs = useBrowserStore((s) => s.tabs)
  const { activate, close, openInNewTab } = useTabActions()
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const activeEl = useRef<HTMLDivElement>(null)

  // Keep the shown tab visible when the strip scrolls.
  useEffect(() => {
    activeEl.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [activeId, tabs.length])

  const endDrag = (): void => {
    setDragFrom(null)
    setOver(null)
  }

  return (
    <div className="flex shrink-0 items-center gap-1 border-b border-neutral-200 bg-neutral-50 px-1.5 pt-1.5">
      <div
        role="tablist"
        aria-label="Open tabs"
        className="flex min-w-0 items-end gap-0.5 overflow-x-auto [scrollbar-width:none]"
      >
        {tabs.map((tab, i) => {
          const active = tab.id === activeId
          const target = parseTabPath(tab.path)
          const Icon = ICONS[target.kind]
          const title =
            target.kind === 'browser'
              ? browserTabs[target.id]?.title || browserTabs[target.id]?.url || 'New browser tab'
              : tabTitle(tab.path, tree)
          return (
            <div
              key={tab.id}
              ref={active ? activeEl : undefined}
              role="tab"
              aria-selected={active}
              draggable
              onDragStart={(e) => {
                setDragFrom(i)
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/x-central-brain-tab', tab.id)
              }}
              onDragOver={(e) => {
                if (dragFrom === null) return
                e.preventDefault()
                setOver(i)
              }}
              onDrop={(e) => {
                e.preventDefault()
                if (dragFrom !== null) move(dragFrom, i)
                endDrag()
              }}
              onDragEnd={endDrag}
              onAuxClick={(e) => {
                if (e.button !== 1) return
                e.preventDefault()
                close(tab.id)
              }}
              onMouseDown={(e) => {
                if (e.button === 1) e.preventDefault() // no auto-scroll
              }}
              className={`group relative flex h-8 w-44 min-w-24 shrink items-center rounded-t-md text-sm ${
                active
                  ? 'bg-white font-medium text-neutral-900'
                  : 'text-neutral-600 hover:bg-neutral-200/60'
              } ${over === i && dragFrom !== null && dragFrom !== i ? 'ring-2 ring-blue-300' : ''} ${
                dragFrom === i ? 'opacity-50' : ''
              }`}
            >
              <button
                type="button"
                onClick={() => activate(tab.id)}
                title={title}
                draggable={false}
                className="flex min-w-0 flex-1 items-center gap-2 px-2.5 text-left"
              >
                <Icon className="shrink-0 text-neutral-500" />
                <span className="truncate pr-4">{title}</span>
              </button>
              <button
                type="button"
                onClick={() => close(tab.id)}
                aria-label={`Close ${title}`}
                title="Close tab (Ctrl+W)"
                className={`absolute right-1 rounded p-0.5 text-neutral-500 hover:bg-neutral-300 hover:text-neutral-900 focus-visible:opacity-100 group-hover:opacity-100 ${
                  active ? 'opacity-100' : 'opacity-0'
                }`}
              >
                <CloseIcon />
              </button>
            </div>
          )
        })}
      </div>
      <button
        type="button"
        onClick={() => openInNewTab('/')}
        aria-label="New tab"
        title="New tab (Ctrl+T)"
        className="mb-1 shrink-0 rounded-md p-1.5 text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900"
      >
        <PlusIcon />
      </button>
    </div>
  )
}
