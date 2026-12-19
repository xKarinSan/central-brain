import { describe, expect, it } from 'vitest'
import { DIAGRAM_HREF, DIAGRAM_LINE, diagramHref, diagramRefs } from './diagramLink'

const A = 'c3e1b5f4-7d9a-4e3c-9f40-2d8bab6c3001'
const B = 'c3e1b5f4-7d9a-4e3c-9f40-2d8bab6c3002'

describe('diagram links', () => {
  it('builds and reads the href', () => {
    expect(DIAGRAM_HREF.exec(diagramHref(A))?.[1]).toBe(A)
    expect(DIAGRAM_HREF.test('diagram:nope')).toBe(false)
    expect(DIAGRAM_HREF.test('https://diagram:' + A)).toBe(false)
  })

  it('matches a whole line, with brackets in the title escaped', () => {
    expect(DIAGRAM_LINE.exec(`[Flow](diagram:${A})`)?.[1]).toBe(A)
    expect(DIAGRAM_LINE.exec(`[a \\[b\\] c](diagram:${A})`)?.[1]).toBe(A)
    expect(DIAGRAM_LINE.test(`text [Flow](diagram:${A})`)).toBe(false)
  })

  it('lists the ids in order, once each, and skips code fences', () => {
    const body = [
      `[One](diagram:${B})`,
      '',
      'text',
      '',
      `[Two](diagram:${A})`,
      '',
      `[One again](diagram:${B})`,
      '',
      '```',
      `[Fenced](diagram:${'c3e1b5f4-7d9a-4e3c-9f40-2d8bab6c3003'})`,
      '```'
    ].join('\n')
    expect(diagramRefs(body)).toEqual([B, A])
  })
})
