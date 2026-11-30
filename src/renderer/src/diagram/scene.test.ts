import { describe, expect, it } from 'vitest'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import {
  applyLink,
  applyStyle,
  fitImage,
  isEmptyScene,
  isLinkable,
  linkView,
  parseScene,
  STICKY_COLORS,
  stickySkeleton,
  styleView,
  TOOL_IDS,
  TOOL_KEYS,
  wrapText
} from './scene'

// 10px per character, so wrapping is easy to reason about.
const measure = (text: string): number => text.length * 10

const base = {
  angle: 0,
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  version: 1,
  versionNonce: 1,
  isDeleted: false,
  boundElements: null,
  updated: 1
}

const rect = (over: Record<string, unknown> = {}): ExcalidrawElement =>
  ({
    ...base,
    id: 'r',
    type: 'rectangle',
    x: 100,
    y: 100,
    width: 200,
    height: 100,
    boundElements: [{ id: 't', type: 'text' }],
    ...over
  }) as unknown as ExcalidrawElement

const text = (over: Record<string, unknown> = {}): ExcalidrawElement =>
  ({
    ...base,
    id: 't',
    type: 'text',
    x: 150,
    y: 140,
    width: 100,
    height: 25,
    fontSize: 20,
    fontFamily: 5,
    lineHeight: 1.25,
    text: 'hello world',
    originalText: 'hello world',
    textAlign: 'center',
    verticalAlign: 'middle',
    containerId: 'r',
    ...over
  }) as unknown as ExcalidrawElement

const sel = (...ids: string[]): Set<string> => new Set(ids)

describe('wrapText', () => {
  it('breaks at spaces and keeps existing line breaks', () => {
    expect(wrapText('aaa bbb ccc', 70, 20, 5, measure)).toBe('aaa bbb\nccc')
    expect(wrapText('a\nb', 500, 20, 5, measure)).toBe('a\nb')
  })
  it('leaves a word longer than the width on its own line', () => {
    expect(wrapText('abcdefghij k', 50, 20, 5, measure)).toBe('abcdefghij\nk')
  })
})

describe('applyStyle', () => {
  it('colors the selected element and the text inside it', () => {
    const out = applyStyle([rect(), text()], sel('r'), { strokeColor: '#c7413a' }, measure)!
    expect(out[0].strokeColor).toBe('#c7413a')
    expect(out[1].strokeColor).toBe('#c7413a')
    expect(out[0].version).toBe(2)
  })

  it('sets the background of shapes but not of text', () => {
    const out = applyStyle(
      [rect(), text()],
      sel('r', 't'),
      { backgroundColor: '#e3f2e8' },
      measure
    )!
    expect(out[0].backgroundColor).toBe('#e3f2e8')
    expect(out[1].backgroundColor).toBe('transparent')
  })

  it('sets line style and width on shapes and arrows, but not on the text inside', () => {
    const out = applyStyle(
      [rect(), text()],
      sel('r'),
      { strokeStyle: 'dotted', strokeWidth: 4 },
      measure
    )!
    expect(out[0]).toMatchObject({ strokeStyle: 'dotted', strokeWidth: 4 })
    expect(out[1].version).toBe(1)
    const arrow = { ...rect(), id: 'a', type: 'arrow', boundElements: null } as ExcalidrawElement
    const dashed = applyStyle([arrow], sel('a'), { strokeStyle: 'dashed' }, measure)!
    expect(dashed[0]).toMatchObject({ strokeStyle: 'dashed' })
  })

  it('returns null when nothing is selected or nothing applies', () => {
    expect(applyStyle([rect(), text()], sel(), { strokeColor: 'red' }, measure)).toBeNull()
    expect(
      applyStyle([rect({ boundElements: null })], sel('r'), { fontSize: 28 }, measure)
    ).toBeNull()
  })

  it('grows a shape that is too small for the larger text and keeps the text inside', () => {
    const out = applyStyle(
      [rect({ width: 100, height: 40 }), text()],
      sel('r'),
      { fontSize: 36 },
      measure
    )!
    const [r, t] = out
    expect(t).toMatchObject({ fontSize: 36 })
    expect(r.height).toBeGreaterThanOrEqual(t.height + 10)
    expect(t.y).toBeGreaterThanOrEqual(r.y)
    expect(t.y + t.height).toBeLessThanOrEqual(r.y + r.height)
  })

  it('places text by horizontal and vertical alignment', () => {
    const left = applyStyle(
      [rect(), text()],
      sel('r'),
      { textAlign: 'left', verticalAlign: 'top' },
      measure
    )!
    expect(left[1].x).toBe(105)
    expect(left[1].y).toBe(105)
    const right = applyStyle(
      [rect(), text()],
      sel('r'),
      { textAlign: 'right', verticalAlign: 'bottom' },
      measure
    )!
    expect(right[1].x + right[1].width).toBe(295)
    expect(right[1].y + right[1].height).toBe(195)
  })

  it('resizes free text without a shape', () => {
    const free = text({
      containerId: null,
      text: 'abcd',
      originalText: 'abcd',
      width: 1,
      height: 1
    })
    const out = applyStyle([free], sel('t'), { fontSize: 28 }, measure)!
    expect(out[0]).toMatchObject({ fontSize: 28, width: 40, height: 35 })
  })

  it('does not change elements outside the selection', () => {
    const other = rect({ id: 'o', boundElements: null })
    const out = applyStyle([rect(), text(), other], sel('r'), { strokeColor: 'red' }, measure)!
    expect(out[2]).toBe(other)
  })
})

describe('styleView', () => {
  const defaults = {
    currentItemStrokeColor: '#1e1e1e',
    currentItemBackgroundColor: 'transparent',
    currentItemFontSize: 20,
    currentItemTextAlign: 'left' as const,
    currentItemStrokeStyle: 'solid',
    currentItemStrokeWidth: 2
  }
  it('uses the defaults when nothing is selected', () => {
    expect(styleView([rect(), text()], sel(), defaults)).toMatchObject({
      strokeColor: '#1e1e1e',
      fontSize: 20,
      textAlign: 'left',
      hasContainerText: false
    })
  })
  it('reads line style and width from the selected shape, else the defaults', () => {
    expect(styleView([rect()], sel(), defaults)).toMatchObject({
      strokeStyle: 'solid',
      strokeWidth: 2
    })
    expect(
      styleView([rect({ strokeStyle: 'dashed', strokeWidth: 4 })], sel('r'), defaults)
    ).toMatchObject({ strokeStyle: 'dashed', strokeWidth: 4 })
  })
  it('reads the text inside a selected shape', () => {
    const view = styleView(
      [rect({ backgroundColor: '#fff' }), text({ fontSize: 28, textAlign: 'right' })],
      sel('r'),
      defaults
    )
    expect(view).toMatchObject({
      backgroundColor: '#fff',
      fontSize: 28,
      textAlign: 'right',
      verticalAlign: 'middle',
      hasContainerText: true
    })
  })
})

describe('tools and post-it notes', () => {
  it('maps ellipse, diamond and post-it keys and keeps the old ones', () => {
    expect(TOOL_KEYS).toMatchObject({ '2': 'rectangle', d: 'diamond', o: 'ellipse', n: 'sticky' })
    for (const tool of ['ellipse', 'diamond', 'sticky']) expect(TOOL_IDS.has(tool)).toBe(true)
  })

  it('makes a post-it as a plain rectangle centred on the given point', () => {
    const note = stickySkeleton(500, 300)
    expect(note).toMatchObject({
      type: 'rectangle',
      x: 400,
      y: 200,
      width: 200,
      height: 200,
      backgroundColor: STICKY_COLORS[0],
      strokeColor: 'transparent',
      roughness: 0
    })
    expect(note.angle).not.toBe(0)
    expect(Object.keys(note)).not.toContain('customData')
  })
})

describe('scene helpers', () => {
  it('detects an empty canvas', () => {
    expect(isEmptyScene([])).toBe(true)
    expect(isEmptyScene([rect({ isDeleted: true })])).toBe(true)
    expect(isEmptyScene([rect()])).toBe(false)
  })

  it('parses a scene file and rejects anything else', () => {
    const ok = parseScene(
      JSON.stringify({ type: 'excalidraw', elements: [], appState: {}, files: {} })
    )
    expect(ok.ok).toBe(true)
    expect(parseScene('nope').ok).toBe(false)
    expect(parseScene('{"type":"x","elements":[]}').ok).toBe(false)
    expect(parseScene('{"type":"excalidraw","elements":{}}').ok).toBe(false)
  })

  it('fits an image into a box without enlarging it', () => {
    expect(fitImage(960, 480)).toEqual({ width: 480, height: 240 })
    expect(fitImage(100, 50)).toEqual({ width: 100, height: 50 })
  })
})

describe('links on elements', () => {
  it('only web and mail addresses are linkable', () => {
    expect(isLinkable('https://example.com/a?b=1')).toBe(true)
    expect(isLinkable('http://example.com')).toBe(true)
    expect(isLinkable('mailto:a@b.co')).toBe(true)
    for (const bad of [
      'javascript:alert(1)',
      'file:///etc/passwd',
      'example.com',
      'https://',
      ''
    ]) {
      expect(isLinkable(bad)).toBe(false)
    }
  })

  it('linkView needs exactly one selected element', () => {
    const els = [rect({ link: 'https://a.com' }), text()]
    expect(linkView(els, sel('r'))).toEqual({ canLink: true, href: 'https://a.com' })
    expect(linkView(els, sel('t'))).toEqual({ canLink: true, href: null })
    expect(linkView(els, sel('r', 't'))).toEqual({ canLink: false, href: null })
    expect(linkView(els, sel())).toEqual({ canLink: false, href: null })
    expect(linkView([rect({ isDeleted: true })], sel('r'))).toEqual({ canLink: false, href: null })
  })

  it('applyLink sets the link on the selected element only, as a new version', () => {
    const els = [rect(), text()]
    const next = applyLink(els, sel('r'), 'https://a.com')
    expect(next?.[0]).toMatchObject({ id: 'r', link: 'https://a.com', version: 2 })
    expect(next?.[1]).toBe(els[1])
    expect(els[0]).not.toHaveProperty('link') // the input is not changed
  })

  it('applyLink removes a link with null', () => {
    const next = applyLink([rect({ link: 'https://a.com' })], sel('r'), null)
    expect(next?.[0].link).toBeNull()
  })

  it('applyLink changes nothing for no single selection, a bad address or no difference', () => {
    const els = [rect({ link: 'https://a.com' }), text()]
    expect(applyLink(els, sel('r', 't'), 'https://b.com')).toBeNull()
    expect(applyLink(els, sel(), 'https://b.com')).toBeNull()
    expect(applyLink(els, sel('r'), 'javascript:alert(1)')).toBeNull()
    expect(applyLink(els, sel('r'), 'https://a.com')).toBeNull()
    expect(applyLink([rect()], sel('r'), null)).toBeNull()
  })
})
