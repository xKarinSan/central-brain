import { describe, expect, it } from 'vitest'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import { bindLooseArrows, nearestPivot, pivotPoint, snapToPivots } from './binding'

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

const shape = (id: string, x: number, over: Record<string, unknown> = {}): ExcalidrawElement =>
  ({ ...base, id, type: 'rectangle', x, y: 0, width: 100, height: 100, ...over }) as never

/** An arrow from (x1, y1) to (x2, y2) in scene units. */
const arrow = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  over: Record<string, unknown> = {}
): ExcalidrawElement =>
  ({
    ...base,
    id: 'a',
    type: 'arrow',
    x: x1,
    y: y1,
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
    points: [
      [0, 0],
      [x2 - x1, y2 - y1]
    ],
    startBinding: null,
    endBinding: null,
    elbowed: false,
    ...over
  }) as never

interface Found {
  x: number
  y: number
  width: number
  height: number
  version: number
  points: [number, number][]
  startBinding: { elementId: string; focus: number; gap: number; fixedPoint?: number[] } | null
  endBinding: { elementId: string; focus: number; gap: number; fixedPoint?: number[] } | null
  boundElements: { id: string; type: string }[] | null
}
const find = (list: ExcalidrawElement[], id: string): Found =>
  list.find((e) => e.id === id) as never

/** Both ends of the arrow in scene units. */
const ends = (a: Found): [[number, number], [number, number]] => [
  [a.x, a.y],
  [a.x + a.points[a.points.length - 1][0], a.y + a.points[a.points.length - 1][1]]
]

const ids = (...list: string[]): Set<string> => new Set(list)

describe('pivots', () => {
  it('are the edge middles of a rectangle, the corners of a diamond and the extremes of an ellipse', () => {
    // The same four spots of the bounding box (100 by 60 here), whatever the shape.
    for (const type of ['rectangle', 'diamond', 'ellipse']) {
      const s = shape('s', 10, { type, width: 100, height: 60, y: 20 })
      expect(pivotPoint(s, [0.5, 0])).toEqual([60, 20])
      expect(pivotPoint(s, [1, 0.5])).toEqual([110, 50])
      expect(pivotPoint(s, [0.5, 1])).toEqual([60, 80])
      expect(pivotPoint(s, [0, 0.5])).toEqual([10, 50])
    }
  })

  it('turn with the shape', () => {
    // Turned a quarter turn, the shape's right pivot faces down.
    const s = shape('s', 0, { angle: Math.PI / 2 })
    const [x, y] = pivotPoint(s, [1, 0.5])
    expect(x).toBeCloseTo(50)
    expect(y).toBeCloseTo(100)
  })

  it('are picked by the side a point leans to', () => {
    const s = shape('s', 0)
    expect(nearestPivot(s, [90, 40])).toEqual([1, 0.5])
    expect(nearestPivot(s, [10, 60])).toEqual([0, 0.5])
    expect(nearestPivot(s, [45, 5])).toEqual([0.5, 0])
    expect(nearestPivot(s, [55, 95])).toEqual([0.5, 1])
  })
})

describe('bindLooseArrows', () => {
  it('binds an arrow drawn from inside one shape to inside another, on the pivots that face each other', () => {
    // A is 0..100, B is 300..400, both centred on y = 50.
    const out = bindLooseArrows([shape('A', 0), shape('B', 300), arrow(50, 50, 350, 50)], ids('a'))!
    const a = find(out, 'a')
    expect(a.startBinding).toMatchObject({ elementId: 'A', fixedPoint: [1, 0.5] })
    expect(a.endBinding).toMatchObject({ elementId: 'B', fixedPoint: [0, 0.5] })
    const [start, end] = ends(a)
    expect(start).toEqual([100, 50])
    expect(end).toEqual([300, 50])
    expect(a.points[0]).toEqual([0, 0])
    expect(a.width).toBe(200)
    expect(find(out, 'A').boundElements).toEqual([{ id: 'a', type: 'arrow' }])
    expect(find(out, 'B').boundElements).toEqual([{ id: 'a', type: 'arrow' }])
  })

  it('marks the changed elements as new so Excalidraw saves them', () => {
    const out = bindLooseArrows([shape('A', 0), shape('B', 300), arrow(50, 50, 350, 50)], ids('a'))!
    for (const id of ['a', 'A', 'B']) expect(find(out, id).version).toBe(2)
  })

  it('puts a diamond end on a corner and an ellipse end on an extreme', () => {
    for (const type of ['diamond', 'ellipse']) {
      const out = bindLooseArrows([shape('A', 0, { type }), arrow(50, 50, 500, 50)], ids('a'))!
      expect(ends(find(out, 'a'))[0]).toEqual([100, 50])
    }
  })

  it('binds only the end that is inside a shape and leaves the free end where it is', () => {
    const out = bindLooseArrows([shape('A', 0), arrow(50, 50, 500, 50)], ids('a'))!
    const a = find(out, 'a')
    expect(a.startBinding?.elementId).toBe('A')
    expect(a.endBinding).toBeNull()
    expect(ends(a)[1]).toEqual([500, 50])
  })

  it('binds to the shape drawn on top when shapes overlap', () => {
    const out = bindLooseArrows(
      [shape('under', 0), shape('over', 20), arrow(60, 50, 500, 50)],
      ids('a')
    )!
    expect(find(out, 'a').startBinding?.elementId).toBe('over')
  })

  it('leaves alone an end that is already bound, one outside every shape, and ids not asked for', () => {
    const bound = arrow(50, 50, 500, 50, { startBinding: { elementId: 'A', focus: 0, gap: 5 } })
    expect(bindLooseArrows([shape('A', 0), bound], ids('a'))).toBeNull()
    expect(bindLooseArrows([shape('A', 0), arrow(150, 50, 500, 50)], ids('a'))).toBeNull()
    expect(bindLooseArrows([shape('A', 0), arrow(50, 50, 500, 50)], ids())).toBeNull()
  })

  it('leaves alone an arrow that starts and ends inside the same shape', () => {
    expect(bindLooseArrows([shape('A', 0), arrow(20, 50, 80, 50)], ids('a'))).toBeNull()
  })

  it('ignores elbow arrows, lines, deleted shapes and text inside a shape', () => {
    expect(
      bindLooseArrows([shape('A', 0), arrow(50, 50, 500, 50, { elbowed: true })], ids('a'))
    ).toBeNull()
    expect(
      bindLooseArrows([shape('A', 0), arrow(50, 50, 500, 50, { type: 'line' })], ids('a'))
    ).toBeNull()
    expect(
      bindLooseArrows([shape('A', 0, { isDeleted: true }), arrow(50, 50, 500, 50)], ids('a'))
    ).toBeNull()
    const label = shape('t', 0, { type: 'text', containerId: 'x' })
    expect(bindLooseArrows([label, arrow(50, 50, 500, 50)], ids('a'))).toBeNull()
  })

  it('keeps the other points of a bent arrow', () => {
    const bent = arrow(50, 50, 500, 50, {
      points: [
        [0, 0],
        [50, 300],
        [450, 0]
      ]
    })
    const a = find(bindLooseArrows([shape('A', 0), bent], ids('a'))!, 'a')
    expect(a.points).toHaveLength(3)
    expect(ends(a)[0]).toEqual([50, 100]) // the neighbour is below, so the bottom pivot
    expect(a.x + a.points[2][0]).toBe(500)
  })

  it('keeps the label of a two-point arrow in its middle', () => {
    const label = {
      ...base,
      id: 'l',
      type: 'text',
      x: 0,
      y: 0,
      width: 20,
      height: 10,
      containerId: 'a'
    } as unknown as ExcalidrawElement
    const labelled = arrow(50, 50, 500, 50, { boundElements: [{ id: 'l', type: 'text' }] })
    const out = bindLooseArrows([shape('A', 0), labelled, label], ids('a'))!
    const l = find(out, 'l')
    expect(l.x + 10).toBeCloseTo((100 + 500) / 2)
    expect(l.y + 5).toBeCloseTo(50)
  })
})

describe('snapToPivots', () => {
  /** A bound to B by an arrow whose ends sit on the pivots. */
  const bound = (): ExcalidrawElement[] =>
    bindLooseArrows([shape('A', 0), shape('B', 300), arrow(50, 50, 350, 50)], ids('a'))!

  it('does nothing while every end is on its pivot', () => {
    expect(snapToPivots(bound())).toBeNull()
  })

  it('brings an end back to its pivot when the shape moves', () => {
    const moved = bound().map((e) => (e.id === 'B' ? ({ ...e, x: 500, y: 200 } as never) : e))
    const a = find(snapToPivots(moved)!, 'a')
    expect(ends(a)[0]).toEqual([100, 50])
    expect(ends(a)[1]).toEqual([500, 250]) // B's left pivot
  })

  it('keeps an end on the same pivot when the shape is resized or turned', () => {
    const grown = bound().map((e) =>
      e.id === 'A' ? ({ ...e, width: 300, height: 40 } as never) : e
    )
    expect(ends(find(snapToPivots(grown)!, 'a'))[0]).toEqual([300, 20])
    const turned = bound().map((e) => (e.id === 'A' ? ({ ...e, angle: Math.PI / 2 } as never) : e))
    const [x, y] = ends(find(snapToPivots(turned)!, 'a'))[0]
    expect(x).toBeCloseTo(50)
    expect(y).toBeCloseTo(100)
  })

  it('moves an end that Excalidraw bound on the outline onto the nearest pivot', () => {
    // Bound by Excalidraw: no pivot, the end is on A's right edge but low down.
    const loose = arrow(100, 80, 500, 80, { startBinding: { elementId: 'A', focus: 0.3, gap: 2 } })
    const a = find(snapToPivots([shape('A', 0), loose])!, 'a')
    expect(a.startBinding?.fixedPoint).toEqual([1, 0.5])
    expect(ends(a)[0]).toEqual([100, 50])
    expect(ends(a)[1]).toEqual([500, 80])
  })

  it('rounds an imported pivot such as [1, 0.5001] to the real one', () => {
    const imported = arrow(100, 50, 500, 50, {
      startBinding: { elementId: 'A', focus: 0, gap: 0, mode: 'orbit', fixedPoint: [1, 0.5001] }
    })
    const a = find(snapToPivots([shape('A', 0), imported])!, 'a')
    expect(a.startBinding?.fixedPoint).toEqual([1, 0.5])
  })

  it('leaves alone arrows it is told to skip, free ends, and elbow arrows', () => {
    const moved = bound().map((e) => (e.id === 'B' ? ({ ...e, x: 500 } as never) : e))
    expect(snapToPivots(moved, ids('a'))).toBeNull()
    expect(snapToPivots([shape('A', 0), arrow(100, 80, 500, 80)])).toBeNull()
    const elbow = moved.map((e) => (e.id === 'a' ? ({ ...e, elbowed: true } as never) : e))
    expect(snapToPivots(elbow)).toBeNull()
  })

  it('leaves an end alone when its shape is gone', () => {
    const gone = bound().map((e) =>
      e.id === 'B' ? ({ ...e, isDeleted: true, x: 900 } as never) : e
    )
    expect(snapToPivots(gone)).toBeNull()
  })
})
