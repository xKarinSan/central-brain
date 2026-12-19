import { DIAGRAM_LINE } from '../../shared/diagramLink'
import { removeChildLink } from './childLinks'

const FENCE = /^\s*(```|~~~)/
const CHILD_LINE = /^\[(?:[^\]\\]|\\.)*\]\(\.\/([0-9a-fA-F-]{36})\/main\.md\)\s*$/
const IMAGE = /!\[([^\]]*)\]\(files\/([^)\s/\\]+)\)/g
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

export interface ExportOptions {
  title: string
  /** Name of the folder, beside the .md file, that the images are copied into. */
  assetsFolder: string
  /** The title of a live child page, or undefined when it is trashed or gone. */
  childTitle: (id: string) => string | undefined
  /** A live diagram's title and whether it has a picture to copy, or undefined when it is trashed or gone. */
  diagram?: (id: string) => { title: string; hasImage: boolean } | undefined
}

export interface PreparedExport {
  markdown: string
  /** Names of the images in the note's files/ folder that the text refers to. */
  images: string[]
  /** Ids of the diagrams whose picture the text refers to, as `diagram-<id>.svg` in the assets folder. */
  diagrams: string[]
}

/** A file name that is safe on Windows, macOS and Linux, from a note title. */
export function safeFileName(title: string, fallback = 'Untitled'): string {
  const cleaned = title
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 120)
    .trim()
  return cleaned && !WINDOWS_RESERVED.test(cleaned) ? cleaned : fallback
}

const escapeText = (text: string): string => text.replace(/([\\`*_[\]<>])/g, '\\$1')

/**
 * Turns a note body into a standalone Markdown file.
 *
 * - A `# Title` line is added, because the title is stored apart from the body.
 * - Image paths `files/<name>` become `<assetsFolder>/<name>`, URL-encoded.
 * - Child page links would point at notes that are not in the export, so they become a plain list
 *   of the titles. Trashed children are dropped.
 * - Everything inside code fences is left exactly as it is.
 */
export function prepareMarkdownExport(body: string, options: ExportOptions): PreparedExport {
  let text = body

  // Drop the rows of trashed children first; removeChildLink also tidies the blank lines around them.
  let inFence = false
  for (const line of body.split('\n')) {
    if (FENCE.test(line)) inFence = !inFence
    const id = inFence ? null : CHILD_LINE.exec(line)?.[1]
    if (id && options.childTitle(id) === undefined) text = removeChildLink(text, id)
  }

  const images = new Set<string>()
  const diagrams = new Set<string>()
  const folder = encodeURIComponent(options.assetsFolder)
  const out: string[] = []
  let lastBullet = -1
  inFence = false
  for (const line of text.split('\n')) {
    if (FENCE.test(line)) inFence = !inFence
    if (inFence || FENCE.test(line)) {
      out.push(line)
      continue
    }
    const diagramId = DIAGRAM_LINE.exec(line)?.[1]
    if (diagramId) {
      const info = options.diagram?.(diagramId)
      if (!info) out.push('_Diagram not available_')
      else if (!info.hasImage) out.push(`_Diagram: ${escapeText(info.title)}_`)
      else {
        diagrams.add(diagramId)
        out.push(`![${escapeText(info.title)}](${folder}/diagram-${diagramId}.svg)`)
      }
      continue
    }
    const child = CHILD_LINE.exec(line)?.[1]
    const title = child ? options.childTitle(child) : undefined
    if (child && title !== undefined) {
      // Neighbouring child rows form one tight list, so remove the blank line between them.
      if (lastBullet === out.length - 2 && out[out.length - 1] === '') out.pop()
      out.push(`- ${escapeText(title)}`)
      lastBullet = out.length - 1
      continue
    }
    out.push(
      line.replace(IMAGE, (_match, alt: string, name: string) => {
        images.add(name)
        return `![${alt}](${folder}/${encodeURIComponent(name)})`
      })
    )
  }

  const heading = `# ${escapeText(options.title.trim() || 'Untitled')}`
  const content = out.join('\n').replace(/^\n+/, '').replace(/\s+$/, '')
  return {
    markdown: content ? `${heading}\n\n${content}\n` : `${heading}\n`,
    images: [...images],
    diagrams: [...diagrams]
  }
}
