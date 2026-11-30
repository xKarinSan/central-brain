import { describe, expect, it } from 'vitest'
import type { VaultTree } from '@shared/api'
import { moveBookmark, resolveBookmarks } from './bookmarks'

const tree: VaultTree = {
  notes: [{ id: 'a', title: 'A', children: [{ id: 'a1', title: 'A one', children: [] }] }],
  diagrams: [{ id: 'd', title: 'Diagram', projectId: null }],
  projects: [],
  archivedCount: 0
}

describe('resolveBookmarks', () => {
  it('finds notes at any depth and diagrams, in the order given', () => {
    expect(resolveBookmarks(tree, ['d', 'a1', 'a'])).toEqual([
      { id: 'd', type: 'diagram', title: 'Diagram' },
      { id: 'a1', type: 'note', title: 'A one' },
      { id: 'a', type: 'note', title: 'A' }
    ])
  })

  it('leaves out ids that are not in the tree, and handles no tree', () => {
    expect(resolveBookmarks(tree, ['gone', 'a'])).toEqual([{ id: 'a', type: 'note', title: 'A' }])
    expect(resolveBookmarks(null, ['a'])).toEqual([])
  })
})

describe('moveBookmark', () => {
  const ids = ['a', 'b', 'c', 'd']

  it('moves an item up and down', () => {
    expect(moveBookmark(ids, 'd', 'b')).toEqual(['a', 'd', 'b', 'c'])
    expect(moveBookmark(ids, 'a', 'c')).toEqual(['b', 'a', 'c', 'd'])
  })

  it('moves an item to the end when there is nothing to go before', () => {
    expect(moveBookmark(ids, 'a', null)).toEqual(['b', 'c', 'd', 'a'])
  })

  it('changes nothing for a move onto itself or an unknown id', () => {
    expect(moveBookmark(ids, 'b', 'b')).toBe(ids)
    expect(moveBookmark(ids, 'x', 'b')).toBe(ids)
    expect(moveBookmark(ids, 'a', 'x')).toBe(ids)
  })
})
