import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'

/**
 * Pivots. An arrow end bound to a shape sits on one of the shape's four pivots and stays there as
 * the shape moves, resizes or turns:
 *   rectangle  the middle of each edge
 *   diamond    its four corners
 *   ellipse    its top, right, bottom and left points
 * All three are the same four spots on the shape's bounding box, so a pivot is stored as a
 * `fixedPoint` ratio ([0.5, 0] top, [1, 0.5] right, [0.5, 1] bottom, [0, 0.5] left), the way newer
 * Excalidraw stores it.
 *
 * Excalidraw 0.18.1 itself only follows a fixed point for elbow arrows. For the others it keeps a
 * loose "aim at the centre" binding, which drifts along the edge. So the app binds ends to pivots
 * (`bindLooseArrows`, for ends dropped inside a shape) and puts every bound end back on its pivot
 * after any change (`snapToPivots`).
 */

type Point = [number, number]

/** A pivot as a ratio of the shape's width and height. */
export type Pivot = [number, number]

interface Binding {
  elementId: string
  focus: number
  gap: number
  fixedPoint?: Pivot
}

interface ArrowLike {
  points: Point[]
  startBinding: Binding | null
  endBinding: Binding | null
  elbowed?: boolean
  boundElements: ExcalidrawElement['boundElements']
}

const BINDABLE = new Set(['rectangle', 'diamond', 'ellipse', 'image', 'embeddable', 'iframe'])

const isShape = (el: ExcalidrawElement): boolean =>
  !el.isDeleted &&
  (BINDABLE.has(el.type) || (el.type === 'text' && !(el as { containerId?: unknown }).containerId))

/** A plain arrow. Elbow arrows keep their own fixed-point binding, so they are left alone. */
const isPlainArrow = (el: ExcalidrawElement | undefined): el is ExcalidrawElement & ArrowLike =>
  !!el &&
  !el.isDeleted &&
  el.type === 'arrow' &&
  !(el as { elbowed?: boolean }).elbowed &&
  Array.isArray((el as { points?: unknown }).points) &&
  (el as unknown as ArrowLike).points.length >= 2

const centre = (s: ExcalidrawElement): Point => [s.x + s.width / 2, s.y + s.height / 2]

/** A point in the shape's own frame: centred on it and turned back by its angle. */
function toLocal(s: ExcalidrawElement, p: Point): Point {
  const [cx, cy] = centre(s)
  const dx = p[0] - cx
  const dy = p[1] - cy
  const cos = Math.cos(-s.angle)
  const sin = Math.sin(-s.angle)
  return [dx * cos - dy * sin, dx * sin + dy * cos]
}

function toGlobal(s: ExcalidrawElement, p: Point): Point {
  const [cx, cy] = centre(s)
  const cos = Math.cos(s.angle)
  const sin = Math.sin(s.angle)
  return [cx + p[0] * cos - p[1] * sin, cy + p[0] * sin + p[1] * cos]
}

/** How far the outline is from the centre along a direction, in the shape's own frame. */
function reach(s: ExcalidrawElement, ux: number, uy: number): number {
  const hw = s.width / 2
  const hh = s.height / 2
  if (s.type === 'diamond') return 1 / (Math.abs(ux) / hw + Math.abs(uy) / hh)
  if (s.type === 'ellipse') return 1 / Math.hypot(ux / hw, uy / hh)
  return Math.min(ux === 0 ? Infinity : hw / Math.abs(ux), uy === 0 ? Infinity : hh / Math.abs(uy))
}

function contains(s: ExcalidrawElement, p: Point): boolean {
  if (s.width <= 0 || s.height <= 0) return false
  const [x, y] = toLocal(s, p)
  const len = Math.hypot(x, y)
  if (len === 0) return true
  return len <= reach(s, x / len, y / len)
}

/** The pivot a ratio offset from the centre (-0.5 to 0.5 each way) leans towards. */
function pivotFromOffset(dx: number, dy: number): Pivot {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? [1, 0.5] : [0, 0.5]
  return dy > 0 ? [0.5, 1] : [0.5, 0]
}

/** The pivot of the shape nearest to a point (in scene units). */
export function nearestPivot(s: ExcalidrawElement, p: Point): Pivot {
  const [x, y] = toLocal(s, p)
  return pivotFromOffset(x / s.width, y / s.height)
}

/** Where a pivot is in the scene, turning with the shape. */
export function pivotPoint(s: ExcalidrawElement, pivot: Pivot): Point {
  return toGlobal(s, [(pivot[0] - 0.5) * s.width, (pivot[1] - 0.5) * s.height])
}

function bump<T extends ExcalidrawElement>(el: T, changes: Record<string, unknown>): T {
  return {
    ...el,
    ...changes,
    version: el.version + 1,
    versionNonce: Math.floor(Math.random() * 2 ** 31),
    updated: Date.now()
  }
}

/** Excalidraw keeps the first point at [0, 0] and the size equal to the points' extent. */
function withPoints(pts: Point[]): Record<string, unknown> {
  const [x, y] = pts[0]
  const points = pts.map((p): Point => [p[0] - x, p[1] - y])
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  return {
    x,
    y,
    points,
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys)
  }
}

const globalPoints = (arrow: ExcalidrawElement & ArrowLike): Point[] =>
  arrow.points.map((p) => [arrow.x + p[0], arrow.y + p[1]])

/** The label of a two-point arrow sits in its middle, so it moves with the ends. */
function moveLabel(
  arrow: ExcalidrawElement & ArrowLike,
  pts: Point[],
  byId: ReadonlyMap<string, ExcalidrawElement>,
  next: Map<string, ExcalidrawElement>
): void {
  const label = arrow.boundElements?.find((b) => b.type === 'text')
  const labelEl = label ? byId.get(label.id) : undefined
  if (!labelEl || labelEl.isDeleted || pts.length !== 2) return
  next.set(
    labelEl.id,
    bump(labelEl, {
      x: (pts[0][0] + pts[1][0]) / 2 - labelEl.width / 2,
      y: (pts[0][1] + pts[1][1]) / 2 - labelEl.height / 2
    })
  )
}

const ENDS = [
  { key: 'startBinding', index: () => 0, adjacent: () => 1 },
  { key: 'endBinding', index: (n: number) => n - 1, adjacent: (n: number) => n - 2 }
] as const

/**
 * Binds the loose ends of the given arrows that sit inside a shape. The end goes to the shape's
 * pivot that faces the rest of the arrow, and is recorded on both elements the way Excalidraw
 * does. Returns the full new element list, or null when nothing changes.
 *
 * An end that is already bound, sits on no shape, or whose arrow starts and ends in the same
 * shape is left as it is.
 */
export function bindLooseArrows(
  elements: readonly ExcalidrawElement[],
  arrowIds: ReadonlySet<string>
): ExcalidrawElement[] | null {
  const byId = new Map(elements.map((e) => [e.id, e]))
  const shapes = elements.filter(isShape)
  const next = new Map<string, ExcalidrawElement>()

  /** The shape drawn on top at that point (later in the list is higher). */
  const shapeAt = (p: Point): ExcalidrawElement | undefined => {
    for (let i = shapes.length - 1; i >= 0; i--) if (contains(shapes[i], p)) return shapes[i]
    return undefined
  }

  for (const id of arrowIds) {
    const arrow = byId.get(id)
    if (!isPlainArrow(arrow)) continue

    const pts = globalPoints(arrow)
    const n = pts.length
    const targets: { end: (typeof ENDS)[number]; shape: ExcalidrawElement; pivot: Pivot }[] = []
    for (const end of ENDS) {
      if (arrow[end.key]) continue
      const shape = shapeAt(pts[end.index(n)])
      if (shape) targets.push({ end, shape, pivot: nearestPivot(shape, pts[end.adjacent(n)]) })
    }
    // An arrow drawn wholly inside one shape has nowhere to attach.
    if (targets.length === 2 && targets[0].shape.id === targets[1].shape.id) continue
    if (targets.length === 0) continue

    const changes: Record<string, unknown> = {}
    for (const { end, shape, pivot } of targets) {
      pts[end.index(n)] = pivotPoint(shape, pivot)
      changes[end.key] = { elementId: shape.id, focus: 0, gap: 1, fixedPoint: pivot }
      const current = next.get(shape.id) ?? shape
      if (!current.boundElements?.some((b) => b.id === arrow.id)) {
        next.set(
          shape.id,
          bump(current, {
            boundElements: [...(current.boundElements ?? []), { id: arrow.id, type: 'arrow' }]
          })
        )
      }
    }
    next.set(arrow.id, bump(arrow, { ...withPoints(pts), ...changes }))
    moveLabel(arrow, pts, byId, next)
  }

  if (next.size === 0) return null
  return elements.map((e) => next.get(e.id) ?? e)
}

/** Closer than this, an end counts as sitting on its pivot. */
const EPSILON = 0.001

const samePivot = (a: Pivot | undefined, b: Pivot): boolean => !!a && a[0] === b[0] && a[1] === b[1]

/**
 * Puts every bound arrow end back on its shape's pivot. A binding that has no pivot yet (one
 * Excalidraw made by an end dropped on the outline, or one from an older file) gets the pivot
 * nearest to where the end is; a pivot that is not one of the four moves to the closest.
 *
 * Arrows in `skip` are left alone, so one that is being dragged by hand is not pulled back.
 * Returns the full new element list, or null when every end is already in place.
 */
export function snapToPivots(
  elements: readonly ExcalidrawElement[],
  skip: ReadonlySet<string> = new Set()
): ExcalidrawElement[] | null {
  const byId = new Map(elements.map((e) => [e.id, e]))
  const next = new Map<string, ExcalidrawElement>()

  for (const arrow of elements) {
    if (!isPlainArrow(arrow) || skip.has(arrow.id)) continue
    const pts = globalPoints(arrow)
    const n = pts.length
    const changes: Record<string, unknown> = {}
    let moved = false

    for (const end of ENDS) {
      const binding = arrow[end.key]
      const shape = binding ? byId.get(binding.elementId) : undefined
      if (!binding || !shape || shape.isDeleted || !isShape(shape)) continue
      if (shape.width <= 0 || shape.height <= 0) continue
      const pivot = binding.fixedPoint
        ? pivotFromOffset(binding.fixedPoint[0] - 0.5, binding.fixedPoint[1] - 0.5)
        : nearestPivot(shape, pts[end.index(n)])
      const target = pivotPoint(shape, pivot)
      const at = pts[end.index(n)]
      if (Math.hypot(target[0] - at[0], target[1] - at[1]) > EPSILON) {
        pts[end.index(n)] = target
        moved = true
      }
      if (!samePivot(binding.fixedPoint, pivot)) {
        changes[end.key] = { ...binding, fixedPoint: pivot }
        moved = true
      }
    }
    if (!moved) continue
    next.set(arrow.id, bump(arrow, { ...withPoints(pts), ...changes }))
    moveLabel(arrow, pts, byId, next)
  }

  if (next.size === 0) return null
  return elements.map((e) => next.get(e.id) ?? e)
}
