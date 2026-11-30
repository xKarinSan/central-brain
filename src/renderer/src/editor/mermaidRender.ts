let counter = 0
let ready: Promise<typeof import('mermaid').default> | null = null

/** Loads Mermaid on first use, so notes without diagrams never pay for it. */
function load(): Promise<typeof import('mermaid').default> {
  ready ??= import('mermaid').then(({ default: mermaid }) => mermaid)
  return ready
}

/** Lavender nodes, as in design 02, in light or dark mode. */
function configure(mermaid: typeof import('mermaid').default, dark: boolean): void {
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    themeVariables: dark
      ? {
          darkMode: true,
          background: '#232322',
          primaryColor: '#2f2748',
          primaryBorderColor: '#a386f2',
          primaryTextColor: '#ecebe7',
          lineColor: '#b7b5ae',
          fontFamily: 'inherit'
        }
      : {
          primaryColor: '#efecfd',
          primaryBorderColor: '#8b7be8',
          primaryTextColor: '#2a2a2a',
          lineColor: '#555555',
          fontFamily: 'inherit'
        }
  })
}

export interface RenderedDiagram {
  /** SVG markup with explicit pixel size taken from its viewBox. */
  svg: string
  width: number
  height: number
}

/** The first few lines of a Mermaid error: what went wrong, and where. */
function messageOf(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error)
  const lines = text.split('\n').filter((line) => line.trim() !== '')
  return lines.length > 0 ? lines.slice(0, 4).join('\n') : 'Invalid diagram'
}

/**
 * Renders Mermaid source to SVG. Rejects with a short message on a syntax error, so the caller can
 * show it inline. The source is parsed first because a failed render leaves stray nodes in the page.
 */
export async function renderMermaid(source: string, dark = false): Promise<RenderedDiagram> {
  if (source.trim() === '') throw new Error('Nothing to preview yet. Write some Mermaid in Code.')
  const mermaid = await load()
  try {
    configure(mermaid, dark)
    await mermaid.parse(source)
    const { svg } = await mermaid.render(`mermaid-${++counter}`, source)
    return sized(svg)
  } catch (error) {
    throw new Error(messageOf(error), { cause: error })
  }
}

/** Gives the SVG a fixed size (from its viewBox) so it can be scaled and shown in the viewer. */
function sized(markup: string): RenderedDiagram {
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml')
  const svg = doc.documentElement
  const box = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number)
  const width = box[2] > 0 ? box[2] : 600
  const height = box[3] > 0 ? box[3] : 300
  svg.setAttribute('width', String(width))
  svg.setAttribute('height', String(height))
  svg.removeAttribute('style')
  return { svg: svg.outerHTML, width, height }
}
