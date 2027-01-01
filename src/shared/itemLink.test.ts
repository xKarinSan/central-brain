import { describe, expect, it } from 'vitest'
import { itemLink, looksLikeItemLink, parseItemLink } from './itemLink'

const ID = 'a1c9f3d2-5b7e-4c1a-9d2e-0b6f8e4a1001'

describe('item links', () => {
  it('reads back what it writes, with spaces around it ignored', () => {
    for (const type of ['note', 'diagram', 'project'] as const) {
      expect(itemLink(type, ID)).toBe(`central-brain#${type}s#${ID}`)
      expect(parseItemLink(`  ${itemLink(type, ID)}\n`)).toEqual({ type, id: ID })
    }
  })

  it('rejects anything else', () => {
    for (const text of [
      ID,
      `central-brain#note#${ID}`,
      `central-brain#pages#${ID}`,
      `central-brain#notes#${ID.slice(0, 20)}`,
      `central-brain#notes#${ID}#extra`,
      `central-brain#${ID}`
    ])
      expect(parseItemLink(text)).toBeNull()
  })

  it('tells a broken link from a plain id', () => {
    expect(looksLikeItemLink(' Central-Brain#oops')).toBe(true)
    expect(looksLikeItemLink(ID)).toBe(false)
  })
})
