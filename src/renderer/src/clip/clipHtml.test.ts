// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { clipToMarkdown, imagesOfCapture } from './clipToMarkdown'

const source = { title: 'An article', url: 'https://site.test/a' }
const noImages = imagesOfCapture({})
const md = (html: string, images = noImages): string => clipToMarkdown(html, source, images)

describe('clipToMarkdown', () => {
  it('starts with the source line', () => {
    expect(md('<p>Hello</p>').split('\n\n')[0]).toBe('Source: [An article](https://site.test/a)')
  })

  it('keeps headings, paragraphs, lists, quotes, code and links', () => {
    const out = md(
      '<h2>Title</h2><p>Some <b>bold</b> and <a href="https://x.test/">a link</a>.</p>' +
        '<ul><li>one</li><li>two</li></ul><blockquote><p>quoted</p></blockquote>' +
        '<pre><code>let a = 1</code></pre>'
    )
    expect(out).toContain('## Title')
    expect(out).toContain('Some **bold** and [a link](https://x.test/).')
    expect(out).toMatch(/- one\n- two/)
    expect(out).toContain('> quoted')
    expect(out).toContain('let a = 1')
  })

  it('keeps a table', () => {
    const out = md('<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>')
    expect(out).toContain('| A | B |')
    expect(out).toContain('| 1 | 2 |')
  })

  it('drops scripts, styles, forms and hidden things', () => {
    const out = md(
      '<script>alert(1)</script><style>p{}</style><form><input value="x"><button>Go</button></form>' +
        '<p hidden>secret</p><p>kept</p>'
    )
    expect(out).not.toMatch(/alert|secret|Go/)
    expect(out).toContain('kept')
  })

  it('turns a YouTube embed into a video block address', () => {
    const out = md('<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>')
    expect(out).toContain('https://youtu.be/dQw4w9WgXcQ')
  })

  it('turns another frame into a link', () => {
    const out = md('<iframe src="https://maps.test/x" title="A map"></iframe>')
    expect(out).toContain('[A map](https://maps.test/x)')
  })

  it('keeps a stored image as a files/ path', () => {
    const images = imagesOfCapture({ i0: { path: 'files/abc.png', url: 'https://x.test/a.png' } })
    expect(md('<p><img src="cbclip:i0" alt="a cat"></p>', images)).toContain(
      '![a cat](files/abc.png)'
    )
  })

  it('makes a link of an image that could not be kept', () => {
    const images = imagesOfCapture({ i0: { path: null, url: 'https://x.test/a.png' } })
    expect(md('<img src="cbclip:i0" alt="a cat">', images)).toContain(
      '[Image: a cat](https://x.test/a.png)'
    )
  })

  it('shows a video as its poster and a link', () => {
    const images = imagesOfCapture({ i0: { path: 'files/poster.png', url: '' } })
    const out = md(
      '<video poster="cbclip:i0" src="https://x.test/v.mp4" title="Demo"></video>',
      images
    )
    expect(out).toContain('![Demo](files/poster.png)')
    expect(out).toContain('[Video: Demo](https://x.test/v.mp4)')
  })

  it('removes the address of an unsafe link but keeps its words', () => {
    const out = md('<p><a href="javascript:alert(1)">click me</a></p>')
    expect(out).toContain('click me')
    expect(out).not.toContain('javascript')
  })

  it('refuses nothing for an empty selection', () => {
    expect(md('')).toBe('Source: [An article](https://site.test/a)')
  })

  it('caps very large input', () => {
    const out = md('<p>' + 'x'.repeat(5 * 1024 * 1024) + '</p>')
    expect(out.length).toBeLessThan(4.5 * 1024 * 1024)
  })
})
