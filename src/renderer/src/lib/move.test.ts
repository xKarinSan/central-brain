import { describe, expect, it } from 'vitest'
import type { VaultTree } from '@shared/api'
import { canMove, moveChoices, targetParentId, type DragItem } from './move'

const tree: VaultTree = {
  archivedCount: 0,
  notes: [
    {
      id: 'a',
      title: 'A',
      children: [{ id: 'b', title: 'B', children: [{ id: 'c', title: 'C', children: [] }] }]
    },
    { id: 'd', title: 'D', children: [] }
  ],
  diagrams: [
    { id: 'g1', title: 'G1', projectId: 'p1' },
    { id: 'g2', title: 'G2', projectId: 'p2' },
    { id: 'stray', title: 'Stray', projectId: null }
  ],
  projects: [
    {
      id: 'p1',
      title: 'P1',
      diagrams: [{ id: 'g1', title: 'G1', projectId: 'p1' }],
      children: [
        {
          id: 'p2',
          title: 'P2',
          diagrams: [{ id: 'g2', title: 'G2', projectId: 'p2' }],
          children: []
        }
      ]
    },
    { id: 'p3', title: 'P3', diagrams: [], children: [] }
  ]
}

const note = (id: string): DragItem => ({ id, kind: 'note' })
const project = (id: string): DragItem => ({ id, kind: 'project' })
const diagram = (id: string): DragItem => ({ id, kind: 'diagram' })

describe('canMove for notes', () => {
  it('allows another note or the top level, and refuses itself, its subtree and where it is', () => {
    expect(canMove(tree, note('c'), { kind: 'note', id: 'd' })).toBe(true)
    expect(canMove(tree, note('c'), { kind: 'notes-root' })).toBe(true)
    expect(canMove(tree, note('a'), { kind: 'note', id: 'a' })).toBe(false)
    expect(canMove(tree, note('a'), { kind: 'note', id: 'c' })).toBe(false)
    expect(canMove(tree, note('c'), { kind: 'note', id: 'b' })).toBe(false) // already there
    expect(canMove(tree, note('a'), { kind: 'notes-root' })).toBe(false) // already top level
    expect(canMove(tree, note('a'), { kind: 'project', id: 'p1' })).toBe(false)
    expect(canMove(tree, note('nope'), { kind: 'notes-root' })).toBe(false)
  })
})

describe('canMove for diagrams', () => {
  it('only goes into another project', () => {
    expect(canMove(tree, diagram('g1'), { kind: 'project', id: 'p3' })).toBe(true)
    expect(canMove(tree, diagram('stray'), { kind: 'project', id: 'p1' })).toBe(true)
    expect(canMove(tree, diagram('g1'), { kind: 'project', id: 'p1' })).toBe(false)
    expect(canMove(tree, diagram('g1'), { kind: 'projects-root' })).toBe(false)
    expect(canMove(tree, diagram('g1'), { kind: 'note', id: 'a' })).toBe(false)
  })
})

describe('canMove for projects', () => {
  it('goes under another project or to the top, never into its own subtree', () => {
    expect(canMove(tree, project('p3'), { kind: 'project', id: 'p1' })).toBe(true)
    expect(canMove(tree, project('p2'), { kind: 'projects-root' })).toBe(true)
    expect(canMove(tree, project('p1'), { kind: 'project', id: 'p2' })).toBe(false)
    expect(canMove(tree, project('p1'), { kind: 'project', id: 'p1' })).toBe(false)
    expect(canMove(tree, project('p3'), { kind: 'projects-root' })).toBe(false)
    expect(canMove(tree, project('p2'), { kind: 'project', id: 'p1' })).toBe(false) // already there
  })
})

describe('moveChoices', () => {
  it('lists the valid places, indented like the tree', () => {
    expect(moveChoices(tree, note('c')).map((c) => [c.label, c.depth])).toEqual([
      ['Top level', 0],
      ['A', 0],
      ['D', 0]
    ])
    expect(moveChoices(tree, diagram('g1')).map((c) => c.label)).toEqual(['P2', 'P3'])
    expect(moveChoices(tree, project('p1')).map((c) => c.label)).toEqual(['P3'])
    expect(moveChoices(tree, project('p2')).map((c) => c.label)).toEqual(['Top level', 'P3'])
  })

  it('maps a target to the id to send', () => {
    expect(targetParentId({ kind: 'note', id: 'x' })).toBe('x')
    expect(targetParentId({ kind: 'projects-root' })).toBeNull()
  })
})
