import { readFile, stat } from 'fs/promises'
import type { IndexEntry, SearchHit, SearchResults } from '../../shared/api'
import { parseNote } from './frontmatter'
import type { VaultService } from './VaultService'

/** Most results returned per group. */
export const SEARCH_LIMIT = 50

const SNIPPET_BEFORE = 40
const SNIPPET_AFTER = 90

/** The searchable text of a note: its Markdown body with the syntax taken out. */
export function noteText(fileText: string): string {
  return parseNote(fileText)
    .body.replace(/<\/?(details|summary)>/gi, ' ')
    .replace(/^\s*\[TOC\]\s*$/gim, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1') // images: keep the alt text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // links: keep the text
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '') // headings, quotes, list markers
    .replace(/^\s*(```|~~~).*$/gm, ' ') // code fences (the code itself stays)
    .replace(/^\s*\|?\s*:?-{3,}.*$/gm, ' ') // table separator rows
    .replace(/[*_~`|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The searchable text of a diagram: the words written in it. Unreadable scenes have none. */
export function diagramText(sceneJson: string): string {
  try {
    const scene = JSON.parse(sceneJson) as { elements?: unknown }
    if (!Array.isArray(scene.elements)) return ''
    return scene.elements
      .filter(
        (el): el is { text?: unknown; originalText?: unknown } =>
          !!el && typeof el === 'object' && el.type === 'text' && el.isDeleted !== true
      )
      .map((el) => (typeof el.originalText === 'string' ? el.originalText : el.text))
      .filter((t): t is string => typeof t === 'string')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
  } catch {
    return ''
  }
}

/** The searchable text of a project: its description. */
export function projectText(metaJson: string): string {
  try {
    const meta = JSON.parse(metaJson) as { description?: unknown }
    return typeof meta.description === 'string' ? meta.description.replace(/\s+/g, ' ').trim() : ''
  } catch {
    return ''
  }
}

/** The words of a query, lower case. */
export function queryTerms(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean)
}

/** A short piece of `text` around the first of `terms` it contains, or null. */
export function snippetOf(text: string, terms: string[]): string | null {
  const lower = text.toLowerCase()
  let at = -1
  let length = 0
  for (const term of terms) {
    const i = lower.indexOf(term)
    if (i >= 0 && (at < 0 || i < at)) {
      at = i
      length = term.length
    }
  }
  if (at < 0) return null
  let start = Math.max(0, at - SNIPPET_BEFORE)
  let end = Math.min(text.length, at + length + SNIPPET_AFTER)
  // Do not cut a word in half.
  if (start > 0) {
    const space = text.indexOf(' ', start)
    if (space >= 0 && space < at) start = space + 1
  }
  if (end < text.length) {
    const space = text.lastIndexOf(' ', end)
    if (space > at + length) end = space
  }
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`
}

const time = (iso: string | undefined): number => (iso ? Date.parse(iso) || 0 : 0)

/**
 * Finds live notes, diagrams and projects. Titles and locations come from the index; the text of
 * each file is read when a title alone does not match, and kept until the file changes on disk.
 */
export class SearchService {
  private readonly texts = new Map<string, { stamp: string; text: string }>()

  constructor(private readonly vault: VaultService) {}

  async search(query: string, limit = SEARCH_LIMIT): Promise<SearchResults> {
    const index = this.vault.getIndex()
    const terms = queryTerms(query)
    const live = Object.entries(index).filter(([, item]) => !item.deleted)

    const hits = await Promise.all(
      live.map(async ([id, item]): Promise<SearchHit | null> => {
        const path = this.pathOf(id, item)
        const label = [item.title, ...path].join('\n').toLowerCase()
        const missing = terms.filter((t) => !label.includes(t))
        let snippet: string | null = null
        if (missing.length > 0) {
          const text = await this.textOf(id, item)
          const lower = text.toLowerCase()
          if (!missing.every((t) => lower.includes(t))) return null
          snippet = snippetOf(text, missing)
        }
        return {
          id,
          type: item.type,
          title: item.title,
          path,
          snippet,
          lastUpdatedAt: item.lastUpdatedAt ?? new Date(0).toISOString()
        }
      })
    )

    const newestFirst = (a: SearchHit, b: SearchHit): number =>
      time(b.lastUpdatedAt) - time(a.lastUpdatedAt) || a.title.localeCompare(b.title)
    const found = hits.filter((h): h is SearchHit => h !== null).sort(newestFirst)
    return {
      query,
      notes: found.filter((h) => h.type === 'note').slice(0, limit),
      diagrams: found.filter((h) => h.type !== 'note').slice(0, limit)
    }
  }

  /** Titles of the parents, top level first: parent notes for a note, projects for the rest. */
  private pathOf(id: string, item: IndexEntry): string[] {
    const index = this.vault.getIndex()
    const titles: string[] = []
    const seen = new Set([id])
    for (let p = item.parent; p && !seen.has(p); p = index[p]?.parent ?? null) {
      seen.add(p)
      const parent = index[p]
      if (!parent) break
      titles.unshift(parent.title)
    }
    return titles
  }

  /** The file's searchable text, read again only when the file changed. Missing files have none. */
  private async textOf(id: string, { type, lastUpdatedAt }: IndexEntry): Promise<string> {
    const file =
      type === 'note'
        ? this.vault.notePath(id)
        : type === 'diagram'
          ? this.vault.diagramPath(id)
          : this.vault.projectMetaPath(id)
    try {
      const info = await stat(file)
      const stamp = `${info.mtimeMs}:${info.size}:${lastUpdatedAt ?? ''}`
      const cached = this.texts.get(id)
      if (cached?.stamp === stamp) return cached.text
      const raw = await readFile(file, 'utf8')
      const text =
        type === 'note' ? noteText(raw) : type === 'diagram' ? diagramText(raw) : projectText(raw)
      this.texts.set(id, { stamp, text })
      return text
    } catch {
      this.texts.delete(id)
      return ''
    }
  }
}
