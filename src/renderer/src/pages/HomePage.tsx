import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { HomeData, RecentDiagram, RecentNote } from '@shared/api'
import { DiagramIcon, FileIcon, UploadIcon } from '../components/Icons'
import { useCreateAndOpen } from '../hooks/useCreateAndOpen'
import { useNewTabLinkProps } from '../hooks/useTabs'
import { ImportDiagramMenu } from '../components/ImportDiagramMenu'
import { relativeTime } from '../lib/relativeTime'
import { useVaultStore } from '../store/vaultStore'

const cardBase =
  'overflow-hidden rounded-lg border border-neutral-200 bg-white transition-colors hover:border-neutral-300 hover:bg-neutral-50'

function ActionCard({
  title,
  subtitle,
  tone,
  icon,
  onClick
}: {
  title: string
  subtitle: string
  tone: string
  icon: React.ReactNode
  onClick: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${cardBase} flex items-center gap-4 p-5 text-left`}
    >
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${tone}`}>
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block font-semibold text-neutral-900">{title}</span>
        <span className="block text-sm text-neutral-500">{subtitle}</span>
      </span>
    </button>
  )
}

function noteMeta(note: RecentNote): string {
  const parts: string[] = []
  if (note.parentTitle) parts.push(note.parentTitle)
  if (note.subPageCount > 0) {
    parts.push(`${note.subPageCount} sub-page${note.subPageCount === 1 ? '' : 's'}`)
  }
  return parts.length > 0 ? parts.join(' · ') : 'Top-level'
}

function NoteCard({ note }: { note: RecentNote }): React.JSX.Element {
  const linkProps = useNewTabLinkProps()
  return (
    <Link
      to={`/note/${note.id}`}
      className={`${cardBase} block`}
      {...linkProps(`/note/${note.id}`)}
    >
      <div className="h-14 bg-neutral-100" />
      <div className="px-4 py-3">
        <div className="truncate text-sm font-semibold text-neutral-900" title={note.title}>
          {note.title}
        </div>
        <div className="mt-0.5 truncate text-xs text-neutral-500">{noteMeta(note)}</div>
        <div className="truncate text-xs text-neutral-500">
          Edited {relativeTime(note.lastUpdatedAt)}
        </div>
      </div>
    </Link>
  )
}

const dots = {
  backgroundImage: 'radial-gradient(circle, var(--cb-dots) 1px, transparent 1px)',
  backgroundSize: '12px 12px'
}

function DiagramCard({ diagram }: { diagram: RecentDiagram }): React.JSX.Element {
  const [thumbnail, setThumbnail] = useState<string | null>(null)
  const linkProps = useNewTabLinkProps()
  useEffect(() => {
    let live = true
    window.api.diagram
      .thumbnail(diagram.id)
      .then((svg) => live && setThumbnail(svg))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [diagram.id, diagram.lastUpdatedAt])

  return (
    <Link
      to={`/diagram/${diagram.id}`}
      className={`${cardBase} block`}
      {...linkProps(`/diagram/${diagram.id}`)}
    >
      <div
        className="flex h-30 items-center justify-center bg-neutral-50 text-neutral-300"
        style={dots}
      >
        {thumbnail ? (
          <img
            alt=""
            draggable={false}
            // In dark mode, the same inversion Excalidraw applies to its canvas
            className="h-full w-full object-contain p-2 dark:invert-[0.93] dark:hue-rotate-180"
            src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(thumbnail)}`}
          />
        ) : (
          <DiagramIcon className="h-8 w-8" />
        )}
      </div>
      <div className="px-4 py-3">
        <div className="truncate text-sm font-semibold text-neutral-900" title={diagram.title}>
          {diagram.title}
        </div>
        <div className="truncate text-xs text-neutral-500">
          Edited {relativeTime(diagram.lastUpdatedAt)}
        </div>
      </div>
    </Link>
  )
}

function Section({
  title,
  aside,
  action,
  children
}: {
  title: string
  aside?: string
  action?: React.ReactNode
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section className="mt-10">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-neutral-800">{title}</h2>
        {aside && <span className="text-xs text-neutral-500">{aside}</span>}
        {action && <div className="shrink-0 whitespace-nowrap">{action}</div>}
      </div>
      {children}
    </section>
  )
}

export function HomePage(): React.JSX.Element {
  const tree = useVaultStore((s) => s.tree)
  const [home, setHome] = useState<HomeData | null>(null)
  const createAndOpen = useCreateAndOpen()

  // Refetch whenever the tree changes (create, trash, restore) so the lists stay current.
  useEffect(() => {
    let current = true
    window.api.vault.getHome().then((data) => {
      if (current) setHome(data)
    })
    return () => {
      current = false
    }
  }, [tree])

  return (
    <div className="mx-auto max-w-[1100px] px-6 py-10 min-[700px]:px-12 min-[900px]:px-24 min-[900px]:py-14">
      <h1 className="font-display text-5xl">Home</h1>
      <p className="mt-1 text-neutral-500">All your notes and diagrams, in one local place.</p>

      <div className="mt-10 grid grid-cols-1 gap-4 min-[700px]:grid-cols-2">
        <ActionCard
          title="New note"
          subtitle="Block editor · saved as Markdown (.md)"
          tone="bg-blue-50 text-blue-600"
          icon={<FileIcon className="h-5 w-5" />}
          onClick={() => createAndOpen('note')}
        />
        <ActionCard
          title="New diagram"
          subtitle="Whiteboard canvas · saved as .excalidraw"
          tone="bg-violet-50 text-violet-600"
          icon={<DiagramIcon className="h-5 w-5" />}
          onClick={() => createAndOpen('diagram')}
        />
      </div>

      <Section title="Recent notes" aside="Sorted by last edited">
        {home && home.recentNotes.length === 0 ? (
          <p className="text-sm text-neutral-500">No notes yet. Create one to get started.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 min-[800px]:grid-cols-3 min-[1000px]:grid-cols-4">
            {home?.recentNotes.map((n) => (
              <NoteCard key={n.id} note={n} />
            ))}
          </div>
        )}
      </Section>

      <Section
        title="Recent diagrams"
        action={
          <ImportDiagramMenu
            label="Import Excalidraw files or a folder"
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-neutral-600 hover:bg-neutral-100"
          >
            <UploadIcon /> Import Excalidraw files
          </ImportDiagramMenu>
        }
      >
        {home && home.recentDiagrams.length === 0 ? (
          <p className="text-sm text-neutral-500">No diagrams yet.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 min-[800px]:grid-cols-3 min-[1000px]:grid-cols-4">
            {home?.recentDiagrams.map((d) => (
              <DiagramCard key={d.id} diagram={d} />
            ))}
          </div>
        )}
      </Section>
    </div>
  )
}
