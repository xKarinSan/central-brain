import { describe, expect, it } from 'vitest'
import { addChildLink, remapChildLinks, removeChildLink } from './childLinks'

const ID = '0b2f3c1e-9a4d-4c6e-8f10-2d5b7a9c1e34'
const OTHER = '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f'
const link = (id: string, title = 'Page'): string => `[${title}](./${id}/main.md)`

describe('removeChildLink', () => {
  it('removes a link between paragraphs without leaving a gap', () => {
    expect(removeChildLink(`Before.\n\n${link(ID)}\n\nAfter.\n`, ID)).toBe('Before.\n\nAfter.\n')
  })

  it('removes a link at the end', () => {
    expect(removeChildLink(`Intro.\n\n${link(ID)}`, ID)).toBe('Intro.')
  })

  it('removes a link at the start', () => {
    expect(removeChildLink(`${link(ID)}\n\nText.\n`, ID)).toBe('Text.\n')
  })

  it('removes a link that is the whole body', () => {
    expect(removeChildLink(`${link(ID)}\n`, ID)).toBe('')
  })

  it('keeps links to other children and ordinary links', () => {
    const body = `${link(OTHER, 'Keep')}\n\n[site](https://a.com)\n\n${link(ID)}\n`
    expect(removeChildLink(body, ID)).toBe(`${link(OTHER, 'Keep')}\n\n[site](https://a.com)\n`)
  })

  it('keeps a link that is part of a longer line', () => {
    const body = `See ${link(ID)} for more.\n`
    expect(removeChildLink(body, ID)).toBe(body)
  })

  it('handles titles with escaped brackets and CRLF', () => {
    expect(removeChildLink(`A\r\n\r\n[A \\[x\\] page](./${ID}/main.md)\r\n\r\nB\r\n`, ID)).toBe(
      'A\r\n\r\nB\r\n'
    )
  })

  it('leaves code fences alone', () => {
    const body = '```\n' + link(ID) + '\n```\n'
    expect(removeChildLink(body, ID)).toBe(body)
  })

  it('is a no-op when the link is absent', () => {
    expect(removeChildLink('Plain.\n', ID)).toBe('Plain.\n')
  })
})

describe('addChildLink', () => {
  const A = '11111111-1111-1111-1111-111111111111'
  const B = '22222222-2222-2222-2222-222222222222'
  const C = '33333333-3333-3333-3333-333333333333'

  it('appends as its own paragraph, also to an empty body', () => {
    expect(addChildLink('', A, 'One')).toBe(`[One](./${A}/main.md)\n`)
    expect(addChildLink('Hello\n', A, 'One')).toBe(`Hello\n\n[One](./${A}/main.md)\n`)
  })

  it('inserts after the link of another child, and escapes brackets in the title', () => {
    const body = `[One](./${A}/main.md)\n\n[Two](./${B}/main.md)\n`
    expect(addChildLink(body, C, 'A [x]', A)).toBe(
      `[One](./${A}/main.md)\n\n[A \\[x\\]](./${C}/main.md)\n\n[Two](./${B}/main.md)\n`
    )
  })

  it('appends when the other link is missing or only inside a code fence', () => {
    const fenced = '```\n' + `[One](./${A}/main.md)\n` + '```\n'
    expect(addChildLink(fenced, C, 'New', A)).toBe(`${fenced.trimEnd()}\n\n[New](./${C}/main.md)\n`)
  })
})

describe('remapChildLinks', () => {
  const A = '11111111-1111-1111-1111-111111111111'
  const B = '22222222-2222-2222-2222-222222222222'
  const C = '33333333-3333-3333-3333-333333333333'

  it('rewrites mapped ids and leaves others and fenced lines alone', () => {
    const body =
      `[One](./${A}/main.md)\n\n[Two](./${B}/main.md)\n\n` +
      '```\n' +
      `[One](./${A}/main.md)\n` +
      '```\n'
    const out = remapChildLinks(body, new Map([[A, C]]))
    expect(out).toBe(
      `[One](./${C}/main.md)\n\n[Two](./${B}/main.md)\n\n` +
        '```\n' +
        `[One](./${A}/main.md)\n` +
        '```\n'
    )
  })
})
