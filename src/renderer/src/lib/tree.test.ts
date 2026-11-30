import { describe, expect, it } from 'vitest'
import type { NoteNode, ProjectNode } from '@shared/api'
import { findNote, findNoteAncestors, findProject, projectPathTo } from './tree'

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

describe('projects', () => {
  const diagram = (id: string): ProjectNode['diagrams'][number] => ({
    id,
    title: id,
    projectId: null
  })
  const projects: ProjectNode[] = [
    {
      id: 'p1',
      title: 'P1',
      diagrams: [diagram('d1')],
      children: [{ id: 'p2', title: 'P2', diagrams: [diagram('d2')], children: [] }]
    },
    { id: 'p3', title: 'P3', diagrams: [], children: [] }
  ]

  it('finds a project at any depth', () => {
    expect(findProject(projects, 'p2')?.title).toBe('P2')
    expect(findProject(projects, 'nope')).toBeNull()
  })

  it('lists the projects to open so a project or diagram shows', () => {
    expect(projectPathTo(projects, 'p1')).toEqual([])
    expect(projectPathTo(projects, 'p2')).toEqual(['p1'])
    expect(projectPathTo(projects, 'd1')).toEqual(['p1'])
    expect(projectPathTo(projects, 'd2')).toEqual(['p1', 'p2'])
    expect(projectPathTo(projects, 'nope')).toBeNull()
  })
})
