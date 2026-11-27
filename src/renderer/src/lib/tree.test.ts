import { describe, expect, it } from 'vitest'
import type { NoteNode } from '@shared/api'
import { findNote, findNoteAncestors } from './tree'

const tree: NoteNode[] = [
  {
    id: 'a',
    title: 'A',
    children: [{ id: 'b', title: 'B', children: [{ id: 'c', title: 'C', children: [] }] }]
  },
  { id: 'd', title: 'D', children: [] }
]

describe('tree helpers', () => {
  it('returns the ancestor chain from the top level down', () => {
    expect(findNoteAncestors(tree, 'c')).toEqual(['a', 'b'])
    expect(findNoteAncestors(tree, 'a')).toEqual([])
  })

  it('returns null for unknown ids', () => {
    expect(findNoteAncestors(tree, 'zzz')).toBeNull()
    expect(findNote(tree, 'zzz')).toBeNull()
  })

  it('finds a nested note', () => {
    expect(findNote(tree, 'b')?.title).toBe('B')
  })
})
