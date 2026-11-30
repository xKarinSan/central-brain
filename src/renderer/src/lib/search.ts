import type { SearchHit, SearchResults } from '@shared/api'

/**
 * True for the search shortcut: Ctrl+K or Ctrl+P (Cmd on a Mac). A Ctrl+K the note editor already
 * used for a link (text selected, or the cursor in a link) is marked handled and left alone.
 */
export function isSearchShortcut(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'defaultPrevented'>
): boolean {
  if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return false
  const key = e.key.toLowerCase()
  return key === 'k' || key === 'p'
}

/** The words of a query, lower case, as the search matches them. */
export function searchTerms(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean)
}

export interface Segment {
  text: string
  match: boolean
}

/** Splits text into plain and matching pieces, to show which words matched. */
export function highlight(text: string, terms: string[]): Segment[] {
  if (terms.length === 0 || text === '') return [{ text, match: false }]
  const lower = text.toLowerCase()
  const marked = new Array<boolean>(text.length).fill(false)
  for (const term of terms) {
    for (let i = lower.indexOf(term); i >= 0; i = lower.indexOf(term, i + term.length)) {
      marked.fill(true, i, i + term.length)
    }
  }
  const segments: Segment[] = []
  for (let i = 0; i < text.length;) {
    let j = i
    while (j < text.length && marked[j] === marked[i]) j++
    segments.push({ text: text.slice(i, j), match: marked[i] })
    i = j
  }
  return segments
}

/** Every hit in display order: notes first, then diagrams and projects. */
export function flatHits(results: SearchResults | null): SearchHit[] {
  return results ? [...results.notes, ...results.diagrams] : []
}

/** Where a hit opens in the app. */
export function hitRoute(hit: Pick<SearchHit, 'type' | 'id'>): string {
  return `/${hit.type}/${hit.id}`
}
