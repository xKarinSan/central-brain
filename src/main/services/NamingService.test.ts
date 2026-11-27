import { describe, expect, it } from 'vitest'
import type { IndexEntry, VaultIndex } from '../../shared/api'
import { NamingService } from './NamingService'

const e = (type: 'note' | 'diagram', title: string, deleted = false): IndexEntry => ({
  type,
  title,
  parent: null,
  deleted
})

describe('NamingService', () => {
  const naming = new NamingService()

  it('starts with untitled', () => {
    expect(naming.nextTitle({}, 'note')).toBe('untitled')
  })

  it('counts up past taken names and fills the smallest gap', () => {
    const idx: VaultIndex = {
      a: e('note', 'untitled'),
      b: e('note', 'untitled (2)')
    }
    expect(naming.nextTitle(idx, 'note')).toBe('untitled (1)')
  })

  it('ignores deleted items and items of the other type', () => {
    const idx: VaultIndex = {
      a: e('note', 'untitled', true),
      b: e('diagram', 'untitled')
    }
    expect(naming.nextTitle(idx, 'note')).toBe('untitled')
    expect(naming.nextTitle(idx, 'diagram')).toBe('untitled (1)')
  })

  it('compares case-insensitively', () => {
    expect(naming.nextTitle({ a: e('note', 'Untitled') }, 'note')).toBe('untitled (1)')
  })
})
