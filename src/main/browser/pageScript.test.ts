// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { pageScript, type PageExtract, type PageOp } from './pageScript'

// happy-dom has no layout, so each element says where it is: data-box="left,top,width,height".
const original = Element.prototype.getBoundingClientRect
beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
  Element.prototype.getBoundingClientRect = function (this: Element): DOMRect {
    const [l, t, w, h] = (this.getAttribute('data-box') ?? '0,0,0,0').split(',').map(Number)
    return {
      left: l,
      top: t,
      width: w,
      height: h,
      right: l + w,
      bottom: t + h,
      x: l,
      y: t
    } as DOMRect
  }
})
afterEach(() => {
  Element.prototype.getBoundingClientRect = original
  delete (window as unknown as { __cbPick?: unknown }).__cbPick
  document.body.innerHTML = ''
})

const run = (op: PageOp): unknown =>
  JSON.parse(pageScript({ ...op, maxHtml: 1_000_000, maxImages: 200 }))

const PAGE = `
<div data-box="0,0,1000,800" id="wrap">
  <h1 data-box="0,0,500,100" id="h">Title</h1>
  <p data-box="0,120,500,100" id="p1">First <b>bold</b> and <a href="/rel">a link</a></p>
  <img data-box="0,240,200,100" id="img" src="/pic.png" alt="A pic">
  <p data-box="0,400,500,100" id="p2">Second</p>
  <div data-box="0,520,500,100" id="hid" style="display:none">hidden</div>
  <script data-box="0,0,10,10">evil()</script>
</div>`

describe('pageScript', () => {
  it('a rectangle selects the elements it covers, not their wrapper', () => {
    document.body.innerHTML = PAGE
    // covers the h1, p1 and the image, which is the top 350px
    const r = run({ op: 'rect', fx0: 0, fy0: 0, fx1: 0.6, fy1: 350 / 800 }) as { count: number }
    expect(r.count).toBe(3)
  })

  it('an element crossing the edge is kept when more than half is inside', () => {
    document.body.innerHTML = PAGE
    // p1 spans y 120 to 220; the rectangle ends at 180, so 60% of it is inside
    expect(
      (run({ op: 'rect', fx0: 0, fy0: 110 / 800, fx1: 0.6, fy1: 180 / 800 }) as { count: number })
        .count
    ).toBe(1)
    // ... and dropped when less than half is
    expect(
      (run({ op: 'rect', fx0: 0, fy0: 110 / 800, fx1: 0.6, fy1: 160 / 800 }) as { count: number })
        .count
    ).toBe(0)
  })

  it('never selects hidden elements or scripts', () => {
    document.body.innerHTML = PAGE
    run({ op: 'rect', fx0: 0, fy0: 0, fx1: 1, fy1: 1 })
    const out = run({ op: 'extract' }) as PageExtract
    expect(out.html).not.toContain('hidden')
    expect(out.html).not.toContain('evil')
  })

  it('widens to the parent and narrows to a child, like walking the DOM tree', () => {
    document.body.innerHTML = PAGE
    ;(window as unknown as { __cbPick: { sel: Element[] } }).__cbPick = {
      sel: [document.getElementById('p1') as Element]
    }
    run({ op: 'relation', to: 'parent' })
    const state = (window as unknown as { __cbPick: { sel: Element[] } }).__cbPick
    expect(state.sel.map((e) => e.id)).toEqual(['wrap'])
    run({ op: 'relation', to: 'child' })
    expect(state.sel.map((e) => e.id)).toEqual(['h'])
  })

  it('extracts simple HTML with absolute addresses and cbclip images', () => {
    document.body.innerHTML = PAGE
    run({ op: 'rect', fx0: 0, fy0: 0, fx1: 0.6, fy1: 350 / 800 })
    const out = run({ op: 'extract' }) as PageExtract
    expect(out.html).toContain('<h1>Title</h1>')
    expect(out.html).toContain('<b>bold</b>')
    expect(out.html).toMatch(/href="http[^"]*\/rel"/)
    expect(out.html).toContain('src="cbclip:i0"')
    expect(out.images).toHaveLength(1)
    expect(out.images[0].url).toMatch(/^http[^ ]*\/pic\.png$/)
    expect(out.images[0].alt).toBe('A pic')
  })

  it('refuses to extract with nothing selected', () => {
    document.body.innerHTML = PAGE
    expect(run({ op: 'extract' })).toEqual({ error: 'Nothing is selected' })
  })

  it('refuses an oversized selection', () => {
    document.body.innerHTML = PAGE
    run({ op: 'rect', fx0: 0, fy0: 0, fx1: 1, fy1: 1 })
    const text = pageScript({ op: 'extract', maxHtml: 10, maxImages: 200 })
    expect(JSON.parse(text)).toEqual({ error: 'The selection is too large' })
  })

  it('drops javascript: links and keeps no event handlers or styles', () => {
    document.body.innerHTML =
      '<p data-box="0,0,100,100" onclick="x()" style="color:red"><a href="javascript:alert(1)">go</a></p>'
    run({ op: 'rect', fx0: 0, fy0: 0, fx1: 1, fy1: 1 })
    const out = run({ op: 'extract' }) as PageExtract
    expect(out.html).not.toContain('javascript')
    expect(out.html).not.toContain('onclick')
    expect(out.html).not.toContain('style')
  })

  it('clear forgets the selection', () => {
    document.body.innerHTML = PAGE
    run({ op: 'rect', fx0: 0, fy0: 0, fx1: 1, fy1: 1 })
    expect((run({ op: 'clear' }) as { count: number }).count).toBe(0)
  })
})
