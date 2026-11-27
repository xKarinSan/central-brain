import { describe, expect, it } from 'vitest'
import { removeChildLink } from './childLinks'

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
