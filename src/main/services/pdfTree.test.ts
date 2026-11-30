import { strFromU8, strToU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { VaultIndex } from '../../shared/api'
import { buildZip, planPdfTree } from './pdfTree'

const note = (
  title: string,
  parent: string | null,
  extra: { deleted?: boolean } = {}
): VaultIndex[string] => ({
  type: 'note',
  title,
  parent,
  deleted: !!extra.deleted,
  ...(extra.deleted ? { deletedAt: '2026-11-01T00:00:00.000Z' } : {})
})

describe('planPdfTree', () => {
  it('mirrors the page tree: a folder per page holding its main.pdf and its children', () => {
    const index: VaultIndex = {
      p: note('Parent', null),
      c1: note('Child B', 'p'),
      c2: note('Child A', 'p'),
      g: note('Grandchild', 'c1')
    }
    expect(planPdfTree(index, 'p').map((e) => e.path)).toEqual([
      'Parent/main.pdf',
      'Parent/Child A/main.pdf',
      'Parent/Child B/main.pdf',
      'Parent/Child B/Grandchild/main.pdf'
    ])
    expect(planPdfTree(index, 'p').map((e) => e.id)).toEqual(['p', 'c2', 'c1', 'g'])
  })

  it('exports from any page down, ignoring its ancestors', () => {
    const index: VaultIndex = { p: note('Top', null), c: note('Mid', 'p'), g: note('Leaf', 'c') }
    expect(planPdfTree(index, 'c').map((e) => e.path)).toEqual([
      'Mid/main.pdf',
      'Mid/Leaf/main.pdf'
    ])
  })

  it('leaves out trashed pages and everything under them', () => {
    const index: VaultIndex = {
      p: note('P', null),
      live: note('Live', 'p'),
      dead: note('Dead', 'p', { deleted: true }),
      under: note('Under dead', 'dead'),
      // a live page whose parent is trashed is not reachable from a live parent
      other: note('Other', 'p')
    }
    expect(planPdfTree(index, 'p').map((e) => e.id)).toEqual(['p', 'live', 'other'])
  })

  it('makes names safe and numbers siblings that collide, ignoring case', () => {
    const index: VaultIndex = {
      p: note('Plan: Q4/2026?', null),
      a: note('Same', 'p'),
      b: note('same', 'p'),
      c: note('SAME', 'p'),
      d: note('', 'p'),
      e: note('...', 'p')
    }
    const paths = planPdfTree(index, 'p').map((e) => e.path)
    expect(paths[0]).toBe('Plan Q42026/main.pdf')
    const same = paths.filter((p) => p.toLowerCase().includes('/same')).map((p) => p.toLowerCase())
    expect(same.sort()).toEqual([
      'plan q42026/same (2)/main.pdf',
      'plan q42026/same (3)/main.pdf',
      'plan q42026/same/main.pdf'
    ])
    expect(paths.filter((p) => p.includes('Untitled'))).toHaveLength(2)
    expect(new Set(paths.map((p) => p.toLowerCase())).size).toBe(paths.length)
  })

  it('allows the same name under different parents', () => {
    const index: VaultIndex = {
      p: note('P', null),
      a: note('A', 'p'),
      b: note('B', 'p'),
      x1: note('Notes', 'a'),
      x2: note('Notes', 'b')
    }
    const paths = planPdfTree(index, 'p').map((e) => e.path)
    expect(paths).toContain('P/A/Notes/main.pdf')
    expect(paths).toContain('P/B/Notes/main.pdf')
  })

  it('refuses a missing id or something that is not a note', () => {
    expect(() => planPdfTree({}, 'nope')).toThrow()
    expect(() =>
      planPdfTree({ d: { type: 'diagram', title: 'D', parent: null, deleted: false } }, 'd')
    ).toThrow()
  })
})

describe('buildZip', () => {
  it('stores each file at its path', () => {
    const zip = buildZip([
      { path: 'P/main.pdf', data: strToU8('parent') },
      { path: 'P/Child/main.pdf', data: strToU8('child') }
    ])
    const files = unzipSync(zip)
    expect(Object.keys(files).sort()).toEqual(['P/Child/main.pdf', 'P/main.pdf'])
    expect(strFromU8(files['P/Child/main.pdf'])).toBe('child')
  })
})
