import { describe, expect, it } from 'vitest'
import type { SearchHit } from '@shared/api'
import { flatHits, highlight, hitRoute, isSearchShortcut, searchTerms } from './search'

const key = (over: Partial<KeyboardEvent>): Parameters<typeof isSearchShortcut>[0] => ({
  key: 'k',
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  defaultPrevented: false,
  ...over
})

describe('isSearchShortcut', () => {
  it('matches Ctrl/Cmd + K or P only', () => {
    expect(isSearchShortcut(key({ ctrlKey: true }))).toBe(true)
    expect(isSearchShortcut(key({ metaKey: true }))).toBe(true)
    expect(isSearchShortcut(key({ ctrlKey: true, key: 'P' }))).toBe(true)
    expect(isSearchShortcut(key({}))).toBe(false)
    expect(isSearchShortcut(key({ ctrlKey: true, shiftKey: true }))).toBe(false)
    expect(isSearchShortcut(key({ ctrlKey: true, altKey: true }))).toBe(false)
    expect(isSearchShortcut(key({ ctrlKey: true, key: 'j' }))).toBe(false)
  })

  it('leaves a Ctrl+K the editor used for a link', () => {
    expect(isSearchShortcut(key({ ctrlKey: true, defaultPrevented: true }))).toBe(false)
  })
})

describe('highlight', () => {
  it('marks every place a word appears, ignoring case', () => {
    expect(highlight('Plan the plan', ['plan'])).toEqual([
      { text: 'Plan', match: true },
      { text: ' the ', match: false },
      { text: 'plan', match: true }
    ])
  })

  it('joins overlapping words into one mark', () => {
    expect(highlight('notebook', ['note', 'book'])).toEqual([{ text: 'notebook', match: true }])
  })

  it('returns the text unmarked when there is nothing to find', () => {
    expect(highlight('Plan', [])).toEqual([{ text: 'Plan', match: false }])
    expect(highlight('Plan', ['zzz'])).toEqual([{ text: 'Plan', match: false }])
  })
})

describe('helpers', () => {
  const hit = (id: string, type: SearchHit['type']): SearchHit => ({
    id,
    type,
    title: id,
    path: [],
    snippet: null,
    lastUpdatedAt: ''
  })

  it('splits a query like the search does', () => {
    expect(searchTerms('  Foo bar ')).toEqual(['foo', 'bar'])
  })

  it('lists notes before diagrams and projects', () => {
    const results = {
      query: 'x',
      notes: [hit('n', 'note')],
      diagrams: [hit('d', 'diagram'), hit('p', 'project')]
    }
    expect(flatHits(results).map((h) => h.id)).toEqual(['n', 'd', 'p'])
    expect(flatHits(null)).toEqual([])
  })

  it('routes each type to its page', () => {
    expect(hitRoute(hit('a', 'note'))).toBe('/note/a')
    expect(hitRoute(hit('b', 'diagram'))).toBe('/diagram/b')
    expect(hitRoute(hit('c', 'project'))).toBe('/project/c')
  })
})
