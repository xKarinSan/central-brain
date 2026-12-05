import { describe, expect, it } from 'vitest'
import type { VaultIndex } from '../../shared/api'
import { planProjectPdf } from './projectPdf'

const at = '2026-12-05T00:00:00.000Z'
const item = (
  type: 'project' | 'diagram',
  title: string,
  parent: string | null,
  deleted = false
): VaultIndex[string] => ({ type, title, parent, deleted, lastUpdatedAt: at })

const index: VaultIndex = {
  root: item('project', 'Root', null),
  b: item('diagram', 'B diagram', 'root'),
  a: item('diagram', 'A diagram', 'root'),
  gone: item('diagram', 'Trashed', 'root', true),
  kid2: item('project', 'Zed', 'root'),
  kid1: item('project', 'Alpha', 'root'),
  k1d: item('diagram', 'Alpha one', 'kid1'),
  deep: item('project', 'Deep', 'kid1'),
  deepd: item('diagram', 'Deep one', 'deep'),
  dead: item('project', 'Dead', 'root', true),
  deadd: item('diagram', 'Under dead', 'dead'),
  k2d: item('diagram', 'Zed one', 'kid2'),
  note: item('project', 'Other', null),
  otherd: item('diagram', 'Elsewhere', 'note')
}

const names = (pages: ReturnType<typeof planProjectPdf>): string[] =>
  pages.map((p) => p.diagramName)

describe('planProjectPdf', () => {
  it('lists a project first, then each sub-project in name order, depth first', () => {
    expect(names(planProjectPdf(index, 'root', true))).toEqual([
      'A diagram',
      'B diagram',
      'Alpha one',
      'Deep one',
      'Zed one'
    ])
  })

  it('gives each page the projects around it, the exported one first', () => {
    const pages = planProjectPdf(index, 'root', true)
    expect(pages.find((p) => p.diagramName === 'Deep one')?.projectPath).toEqual([
      'Root',
      'Alpha',
      'Deep'
    ])
    expect(pages[0].projectPath).toEqual(['Root'])
  })

  it('leaves out sub-projects when asked, and anything in the trash', () => {
    expect(names(planProjectPdf(index, 'root', false))).toEqual(['A diagram', 'B diagram'])
    expect(names(planProjectPdf(index, 'root', true))).not.toContain('Under dead')
    expect(names(planProjectPdf(index, 'root', true))).not.toContain('Trashed')
  })

  it('exports a sub-project on its own, with itself as the first name', () => {
    const pages = planProjectPdf(index, 'kid1', true)
    expect(names(pages)).toEqual(['Alpha one', 'Deep one'])
    expect(pages[0].projectPath).toEqual(['Alpha'])
  })

  it('is empty for a project with no diagrams, and rejects what is not a project', () => {
    expect(planProjectPdf({ p: item('project', 'P', null) }, 'p', true)).toEqual([])
    expect(() => planProjectPdf(index, 'a', true)).toThrow(/Unknown project/)
  })
})
