import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import type { ProjectPdfPage } from '@shared/api'

const GIVE_UP_MS = 60_000
/** Scale of the picture: 2x for a sharp print, less for a big diagram, whose longest side stays under MAX_SIDE_PX. */
const SCALE = 2
const MAX_SIDE_PX = 2400

/** A4 in millimetres, the page margin (0.6 in), and what the project path and the title take. */
const A4_SHORT = 210
const A4_LONG = 297
const MARGIN_MM = 15.24
const HEADING_MM = 26

/**
 * One named page per diagram. The page is as wide as an A4 page in the diagram's orientation (long
 * side for a diagram wider than it is tall), so the picture fills the width between the margins.
 * It is as tall as an A4 page, or taller when the picture at that width needs more room, so
 * nothing is split over two pages.
 */
function pageRules(shapes: Drawn['shape'][]): string {
  return shapes
    .map((shape, i) => {
      if (!shape) return ''
      const landscape = shape.width > shape.height
      const width = landscape ? A4_LONG : A4_SHORT
      const picture = (width - 2 * MARGIN_MM) * (shape.height / shape.width)
      const height = Math.max(
        landscape ? A4_SHORT : A4_LONG,
        Math.ceil(picture + HEADING_MM + 2 * MARGIN_MM + 2)
      )
      return `@page pp-${i} { size: ${width}mm ${height}mm; margin: ${MARGIN_MM}mm; }
.project-print-page-${i} { page: pp-${i}; }`
    })
    .join('\n')
}

/** One drawn page: the diagram as an image (or null when it could not be drawn) and its shape. */
interface Drawn {
  page: ProjectPdfPage
  src: string | null
  /** The picture's width and height (any unit), which size and orient its page. */
  shape: { width: number; height: number } | null
}

/**
 * The page a hidden window loads to make a project's PDF. It draws each diagram of the project
 * (and of its sub-projects, for `/all`) the way the PNG export does, one per page, under the
 * project's name and the diagram's name. When every image has loaded it sets `data-print-ready`
 * on the body, the main process's cue to print.
 */
export function PrintProjectPage(): React.JSX.Element {
  const { id = '', scope = 'all' } = useParams()
  const [drawn, setDrawn] = useState<Drawn[] | null>(null)

  useEffect(() => {
    let live = true
    const urls: string[] = []
    const run = async (): Promise<void> => {
      const marks: Record<string, number> = {}
      const t0 = performance.now()
      try {
        const pages = await window.api.project.pdfPlan(id, scope !== 'own')
        // Excalidraw is large and only this page needs it, so it is loaded here, not up front.
        marks.plan = Math.round(performance.now() - t0)
        await import('../diagram/assets')
        const { exportToBlob } = await import('@excalidraw/excalidraw')
        marks.excalidrawLoaded = Math.round(performance.now() - t0)
        const { parseScene } = await import('../diagram/scene')
        const out: Drawn[] = []
        for (const page of pages) {
          let src: string | null = null
          let shape: Drawn['shape'] = null
          try {
            const parsed = parseScene((await window.api.diagram.read(page.diagramId)).json)
            const elements = parsed.ok ? parsed.elements.filter((e) => !e.isDeleted) : []
            if (parsed.ok && elements.length > 0) {
              const blob = await exportToBlob({
                elements: elements as never,
                appState: {
                  exportBackground: true,
                  viewBackgroundColor: '#ffffff',
                  exportWithDarkMode: false
                },
                files: parsed.files as never,
                mimeType: 'image/png',
                exportPadding: 24,
                // The size is known here, so the page's shape comes from it, without decoding the
                // picture again.
                getDimensions: (width, height) => {
                  shape = { width, height }
                  const scale = Math.min(SCALE, MAX_SIDE_PX / Math.max(width, height, 1))
                  return { width: width * scale, height: height * scale, scale }
                }
              })
              src = URL.createObjectURL(blob)
              urls.push(src)
            }
          } catch {
            src = null // this diagram is shown as "could not be drawn"; the others still print
          }
          out.push({ page, src, shape })
        }
        marks.diagramsDrawn = Math.round(performance.now() - t0)
        marks.diagrams = out.length
        document.body.dataset.printTimings = JSON.stringify(marks)
        if (live) setDrawn(out)
      } catch {
        if (live) setDrawn([])
      }
    }
    void run()
    return () => {
      live = false
      urls.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [id, scope])

  // Ready once every image has loaded (or after a long wait, so a stuck one cannot hang the export).
  useEffect(() => {
    if (!drawn) return
    const started = Date.now()
    let stopped = false
    const poll = async (): Promise<void> => {
      await document.fonts.ready
      if (stopped) return
      const loading = Array.from(document.querySelectorAll('.print-root img')).some(
        (img) => !(img as HTMLImageElement).complete
      )
      if (!loading || Date.now() - started > GIVE_UP_MS) {
        requestAnimationFrame(() => {
          document.body.dataset.printReady = '1'
        })
      } else setTimeout(() => void poll(), 100)
    }
    void poll()
    return () => {
      stopped = true
    }
  }, [drawn])

  if (!drawn) return <div />
  return (
    <article className="print-root print-mode bg-white text-neutral-900">
      <style>{pageRules(drawn.map((d) => (d.src ? d.shape : null)))}</style>
      {drawn.map(({ page, src }, i) => (
        <section
          key={page.diagramId}
          className={`project-print-page ${src ? `project-print-page-${i}` : 'project-print-portrait'}`}
        >
          <p className="mb-1 text-sm text-neutral-500">{page.projectPath.join(' / ')}</p>
          <h1 className="mb-4 text-3xl font-bold tracking-tight">
            {page.diagramName.trim() || 'Untitled'}
          </h1>
          {src ? (
            <img src={src} alt={page.diagramName} className="project-print-diagram" />
          ) : (
            <p className="text-neutral-500">This diagram is empty or could not be drawn.</p>
          )}
        </section>
      ))}
    </article>
  )
}
