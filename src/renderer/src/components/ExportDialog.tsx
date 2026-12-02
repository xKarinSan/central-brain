import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import type { ExportFormat } from '@shared/api'
import { isSandbox } from '../lib/sandbox'

export interface ExportOption<F extends string = ExportFormat> {
  format: F
  name: string
  detail: string
  badge: string
  badgeClass: string
}

const NOTE_OPTIONS: ExportOption[] = [
  {
    format: 'md',
    name: 'Markdown',
    detail: isSandbox
      ? 'Downloads a .md file, or a .zip with the images'
      : '.md file, images in a folder beside it',
    badge: 'MD',
    badgeClass: 'bg-blue-50 text-blue-700'
  },
  {
    format: 'pdf',
    name: 'PDF',
    detail: isSandbox
      ? 'Opens your browser’s print dialog: choose Save as PDF'
      : 'Print-ready, as it looks on screen',
    badge: 'PDF',
    badgeClass: 'bg-red-50 text-red-700'
  }
]

/** The extra choice for a page that has child pages: every page as a PDF, in one zip. */
export const PDF_ZIP_OPTION: ExportOption = {
  format: 'pdf-zip',
  name: 'PDF with child pages',
  detail: '.zip with one PDF per page, in folders like the page tree',
  badge: 'ZIP',
  badgeClass: 'bg-amber-50 text-amber-700'
}

export const NOTE_EXPORT_OPTIONS = NOTE_OPTIONS

/**
 * The Export dialog from designs 05 and 06: pick a format, then the system's Save As dialog picks
 * where the file goes. Notes offer Markdown and PDF unless `options` says otherwise. Esc or a
 * click outside closes it.
 */
export function ExportDialog<F extends string = ExportFormat>({
  title,
  options = NOTE_OPTIONS as unknown as ExportOption<F>[],
  onChoose,
  onClose
}: {
  title: string
  options?: ExportOption<F>[]
  onChoose: (format: F) => void
  onClose: () => void
}): React.JSX.Element {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-start justify-center bg-black/20 pt-[16vh]"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-label="Export"
        className="w-[352px] rounded-xl border border-neutral-200 bg-white p-2 shadow-xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="px-2.5 pb-2 pt-2 text-sm font-semibold">Export “{title}”</div>
        {options.map((o, i) => (
          <button
            key={o.format}
            autoFocus={i === 0}
            onClick={() => onChoose(o.format)}
            className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left outline-none hover:bg-neutral-100 focus-visible:bg-neutral-100"
          >
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${o.badgeClass}`}
            >
              {o.badge}
            </span>
            <span>
              <span className="block text-[15px] font-medium text-neutral-900">{o.name}</span>
              <span className="block text-xs text-neutral-500">{o.detail}</span>
            </span>
          </button>
        ))}
        <p className="px-2.5 pb-1.5 pt-2.5 text-xs leading-snug text-neutral-500">
          {isSandbox
            ? 'Next: your browser downloads the file, or shows its print dialog.'
            : 'Next: your system’s “Save as” dialog picks the folder.'}
        </p>
      </div>
    </div>,
    document.body
  )
}
