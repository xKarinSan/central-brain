import { describe, expect, it } from 'vitest'
import { checkExtract, checkPickOp, checkPickResult } from './validate'

describe('checkPickOp', () => {
  it('accepts the steps, with numbers only', () => {
    expect(checkPickOp({ op: 'hover', fx: 0.2, fy: 0.3 })).toEqual({
      op: 'hover',
      fx: 0.2,
      fy: 0.3
    })
    expect(checkPickOp({ op: 'point', fx: 0, fy: 1, add: true })).toMatchObject({ add: true })
    expect(checkPickOp({ op: 'rect', fx0: 0, fy0: 0, fx1: 1, fy1: 1 })).not.toBeNull()
    expect(checkPickOp({ op: 'relation', to: 'parent' })).toEqual({ op: 'relation', to: 'parent' })
    expect(checkPickOp({ op: 'clear' })).toEqual({ op: 'clear' })
  })

  it('drops extra fields and refuses anything else', () => {
    expect(checkPickOp({ op: 'hover', fx: 0.2, fy: 0.3, code: 'alert(1)' })).toEqual({
      op: 'hover',
      fx: 0.2,
      fy: 0.3
    })
    expect(checkPickOp({ op: 'hover', fx: '0.2', fy: 0.3 })).toBeNull()
    expect(checkPickOp({ op: 'hover', fx: NaN, fy: 0.3 })).toBeNull()
    expect(checkPickOp({ op: 'hover', fx: 40, fy: 0.3 })).toBeNull()
    expect(checkPickOp({ op: 'relation', to: 'sibling' })).toBeNull()
    expect(checkPickOp({ op: 'scroll', dx: 0, dy: 1e9 })).toBeNull()
    expect(checkPickOp({ op: 'extract' })).toBeNull()
    expect(checkPickOp('hover')).toBeNull()
    expect(checkPickOp(null)).toBeNull()
  })
})

describe('checkPickResult', () => {
  it('keeps good boxes and drops bad ones', () => {
    const text = JSON.stringify({
      boxes: [{ fx: 0.1, fy: 0.2, fw: 0.3, fh: 0.4 }, { fx: 'a' }, null],
      label: 'p',
      count: 2
    })
    expect(checkPickResult(text)).toEqual({
      boxes: [{ fx: 0.1, fy: 0.2, fw: 0.3, fh: 0.4 }],
      label: 'p',
      count: 2
    })
  })

  it('gives an empty result for rubbish', () => {
    expect(checkPickResult('not json')).toEqual({ boxes: [], label: '', count: 0 })
    expect(checkPickResult(5)).toEqual({ boxes: [], label: '', count: 0 })
  })
})

describe('checkExtract', () => {
  const good = {
    title: 'T',
    url: 'https://a.test/',
    html: '<p>x</p>',
    images: [
      { key: 'i0', url: 'https://a.test/a.png', alt: 'a' },
      { key: 'bad key', url: 'https://a.test/b.png', alt: '' }
    ]
  }

  it('accepts a capture and keeps only well-formed images', () => {
    const r = checkExtract(JSON.stringify(good))
    expect(r.html).toBe('<p>x</p>')
    expect(r.images).toEqual([{ key: 'i0', url: 'https://a.test/a.png', alt: 'a' }])
  })

  it('turns an error answer or rubbish into a message', () => {
    expect(() => checkExtract(JSON.stringify({ error: 'Nothing is selected' }))).toThrow(
      'Nothing is selected'
    )
    expect(() => checkExtract('nope')).toThrow(/unreadable/)
    expect(() => checkExtract(undefined)).toThrow()
    expect(() => checkExtract(JSON.stringify({ ...good, html: 'x'.repeat(3_000_000) }))).toThrow(
      /too large/
    )
  })
})
