import type { ExcalidrawElement, ExcalidrawTextElement } from '@excalidraw/excalidraw/element/types'

/** Text styling the properties panel offers. Only what Excalidraw already stores on an element. */
export interface StylePatch {
  strokeColor?: string
  backgroundColor?: string
  fontSize?: number
  textAlign?: 'left' | 'center' | 'right'
  verticalAlign?: 'top' | 'middle' | 'bottom'
  strokeStyle?: StrokeStyle
  strokeWidth?: number
}

export type StrokeStyle = 'solid' | 'dashed' | 'dotted'

/** Line widths the panel offers (Excalidraw's thin, bold and extra bold). */
export const STROKE_WIDTHS = { Thin: 1, Bold: 2, 'Extra bold': 4 } as const

/** The tools on the top toolbar, in the order of design 03. */
export type ToolId =
  | 'hand'
  | 'selection'
  | 'rectangle'
  | 'diamond'
  | 'ellipse'
  | 'arrow'
  | 'line'
  | 'text'
  | 'sticky'
  | 'image'
  | 'eraser'

/** Key shortcuts of the toolbar. Excalidraw's own digits differ, so these take over. */
export const TOOL_KEYS: Record<string, ToolId> = {
  h: 'hand',
  '1': 'selection',
  '2': 'rectangle',
  '3': 'arrow',
  '4': 'line',
  '5': 'text',
  '6': 'image',
  '7': 'eraser',
  d: 'diamond',
  o: 'ellipse',
  n: 'sticky'
}

export const TOOL_IDS = new Set<string>(Object.values(TOOL_KEYS))

export const FONT_SIZES = { S: 16, M: 20, L: 28, XL: 36 } as const

/** Space Excalidraw keeps between a shape's edge and the text inside it. */
const PADDING = 5

const FONT_NAMES: Record<number, string> = {
  1: 'Virgil',
  2: 'Helvetica, Segoe UI Emoji, sans-serif',
  3: 'Cascadia, monospace',
  5: 'Excalifont',
  6: 'Nunito',
  7: 'Lilita One',
  8: 'Comic Shanns',
  9: 'Liberation Sans, sans-serif'
}

export type Measure = (text: string, fontSize: number, fontFamily: number) => number

let context: CanvasRenderingContext2D | null = null
const measureWithCanvas: Measure = (text, fontSize, fontFamily) => {
  context ??= document.createElement('canvas').getContext('2d')
  if (!context) return text.length * fontSize * 0.6
  context.font = `${fontSize}px ${FONT_NAMES[fontFamily] ?? FONT_NAMES[5]}`
  return context.measureText(text).width
}

/** Breaks text into lines no wider than `maxWidth`, keeping the author's own line breaks. */
export function wrapText(
  text: string,
  maxWidth: number,
  fontSize: number,
  fontFamily: number,
  measure: Measure = measureWithCanvas
): string {
  const out: string[] = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const word of paragraph.split(' ')) {
      const next = line ? `${line} ${word}` : word
      if (line && measure(next, fontSize, fontFamily) > maxWidth) {
        out.push(line)
        line = word
      } else {
        line = next
      }
    }
    out.push(line)
  }
  return out.join('\n')
}

function textSize(
  text: string,
  fontSize: number,
  fontFamily: number,
  lineHeight: number,
  measure: Measure
): { width: number; height: number } {
  const lines = text.split('\n')
  const width = Math.max(1, ...lines.map((l) => measure(l, fontSize, fontFamily)))
  return { width, height: lines.length * fontSize * lineHeight }
}

/** A changed copy of the element, marked as new so Excalidraw redraws and saves it. */
function bump<T extends ExcalidrawElement>(el: T, changes: Record<string, unknown>): T {
  return {
    ...el,
    ...changes,
    version: el.version + 1,
    versionNonce: Math.floor(Math.random() * 2 ** 31),
    updated: Date.now()
  }
}

const isText = (el: ExcalidrawElement): el is ExcalidrawTextElement => el.type === 'text'

/** The text element bound inside a shape, if any. */
export function boundTextOf(
  el: ExcalidrawElement,
  byId: ReadonlyMap<string, ExcalidrawElement>
): ExcalidrawTextElement | null {
  const ref = el.boundElements?.find((b) => b.type === 'text')
  const text = ref ? byId.get(ref.id) : undefined
  return text && isText(text) && !text.isDeleted ? text : null
}

/**
 * Applies a style to the selected elements and returns the full new element list, or null when
 * nothing would change. A selected shape passes its styles on to the text inside it. Text is laid
 * out again for the new size (wrapped to the shape, placed by its alignment), and a shape that is
 * too small for its text grows.
 */
export function applyStyle(
  elements: readonly ExcalidrawElement[],
  selectedIds: ReadonlySet<string>,
  patch: StylePatch,
  measure: Measure = measureWithCanvas
): ExcalidrawElement[] | null {
  const byId = new Map(elements.map((e) => [e.id, e]))
  const next = new Map<string, ExcalidrawElement>()
  const touched = new Set<string>()

  for (const id of selectedIds) {
    const el = byId.get(id)
    if (!el || el.isDeleted) continue
    touched.add(id)
    const inner = boundTextOf(el, byId)
    if (inner) touched.add(inner.id)
  }

  for (const id of touched) {
    const el = byId.get(id)!
    const changes: Record<string, unknown> = {}
    if (patch.strokeColor !== undefined) changes.strokeColor = patch.strokeColor
    if (patch.backgroundColor !== undefined && !isText(el))
      changes.backgroundColor = patch.backgroundColor
    // Line style and width belong to the outline, so text inside a shape keeps its own.
    if (patch.strokeStyle !== undefined && !isText(el)) changes.strokeStyle = patch.strokeStyle
    if (patch.strokeWidth !== undefined && !isText(el)) changes.strokeWidth = patch.strokeWidth
    if (isText(el)) {
      if (patch.fontSize !== undefined) changes.fontSize = patch.fontSize
      if (patch.textAlign !== undefined) changes.textAlign = patch.textAlign
      if (patch.verticalAlign !== undefined && el.containerId)
        changes.verticalAlign = patch.verticalAlign
    }
    if (Object.keys(changes).length > 0) next.set(id, bump(el, changes))
  }
  if (next.size === 0) return null

  // Text that changed size or alignment is measured again and placed.
  for (const [id, el] of [...next]) {
    if (!isText(el)) continue
    const old = byId.get(id) as ExcalidrawTextElement
    const layoutChanged =
      el.fontSize !== old.fontSize ||
      el.textAlign !== old.textAlign ||
      el.verticalAlign !== old.verticalAlign
    if (!layoutChanged) continue
    const container = el.containerId ? (next.get(el.containerId) ?? byId.get(el.containerId)) : null
    const lineHeight = el.lineHeight as unknown as number
    if (!container) {
      next.set(id, bump(el, textSize(el.text, el.fontSize, el.fontFamily, lineHeight, measure)))
      continue
    }
    const raw = el.originalText ?? el.text
    const wrapped = wrapText(
      raw,
      container.width - PADDING * 2,
      el.fontSize,
      el.fontFamily,
      measure
    )
    const size = textSize(wrapped, el.fontSize, el.fontFamily, lineHeight, measure)
    const minHeight = size.height + PADDING * 2
    const grown = container.height < minHeight ? bump(container, { height: minHeight }) : container
    if (grown !== container) next.set(container.id, grown)
    const x =
      el.textAlign === 'left'
        ? grown.x + PADDING
        : el.textAlign === 'right'
          ? grown.x + grown.width - PADDING - size.width
          : grown.x + (grown.width - size.width) / 2
    const y =
      el.verticalAlign === 'top'
        ? grown.y + PADDING
        : el.verticalAlign === 'bottom'
          ? grown.y + grown.height - PADDING - size.height
          : grown.y + (grown.height - size.height) / 2
    next.set(id, bump(el, { text: wrapped, originalText: raw, ...size, x, y }))
  }

  return elements.map((e) => next.get(e.id) ?? e)
}

/** What the properties panel shows for the current selection (or the defaults for new items). */
export interface StyleView {
  strokeColor: string
  backgroundColor: string
  fontSize: number
  textAlign: 'left' | 'center' | 'right'
  verticalAlign: 'top' | 'middle' | 'bottom'
  strokeStyle: StrokeStyle
  strokeWidth: number
  /** True when a selected shape holds text, so vertical alignment means something. */
  hasContainerText: boolean
}

export interface StyleDefaults {
  currentItemStrokeColor: string
  currentItemBackgroundColor: string
  currentItemFontSize: number
  currentItemTextAlign: string
  currentItemStrokeStyle: string
  currentItemStrokeWidth: number
}

export function styleView(
  elements: readonly ExcalidrawElement[],
  selectedIds: ReadonlySet<string>,
  defaults: StyleDefaults
): StyleView {
  const byId = new Map(elements.map((e) => [e.id, e]))
  const first = [...selectedIds].map((id) => byId.get(id)).find((e) => e && !e.isDeleted)
  const text = first ? (isText(first) ? first : boundTextOf(first, byId)) : null
  return {
    strokeColor: first?.strokeColor ?? defaults.currentItemStrokeColor,
    backgroundColor:
      first && !isText(first) ? first.backgroundColor : defaults.currentItemBackgroundColor,
    fontSize: text?.fontSize ?? defaults.currentItemFontSize,
    textAlign: (text?.textAlign ?? defaults.currentItemTextAlign) as StyleView['textAlign'],
    strokeStyle: ((first && !isText(first) ? first.strokeStyle : undefined) ??
      defaults.currentItemStrokeStyle) as StrokeStyle,
    strokeWidth:
      (first && !isText(first) ? first.strokeWidth : undefined) ?? defaults.currentItemStrokeWidth,
    verticalAlign: (text?.containerId ? text.verticalAlign : 'top') as StyleView['verticalAlign'],
    hasContainerText: !!text?.containerId
  }
}

/** The link of the selected element, for the panel's link section. */
export interface LinkView {
  /** True when exactly one element is selected: a link belongs to one element. */
  canLink: boolean
  href: string | null
}

const selectedLive = (
  elements: readonly ExcalidrawElement[],
  selectedIds: ReadonlySet<string>
): ExcalidrawElement[] => {
  const byId = new Map(elements.map((e) => [e.id, e]))
  return [...selectedIds]
    .map((id) => byId.get(id))
    .filter((e): e is ExcalidrawElement => !!e && !e.isDeleted)
}

export function linkView(
  elements: readonly ExcalidrawElement[],
  selectedIds: ReadonlySet<string>
): LinkView {
  const live = selectedLive(elements, selectedIds)
  return live.length === 1
    ? { canLink: true, href: live[0].link ?? null }
    : { canLink: false, href: null }
}

/** Only addresses the app can hand to the system browser. */
export const isLinkable = (href: string): boolean => /^(https?:\/\/|mailto:)\S+$/i.test(href)

/**
 * Sets (a web or mail address) or removes (null) the link of the one selected element. Returns
 * null when nothing changes: no single selection, an address the app will not open, or no change.
 */
export function applyLink(
  elements: readonly ExcalidrawElement[],
  selectedIds: ReadonlySet<string>,
  href: string | null
): ExcalidrawElement[] | null {
  const live = selectedLive(elements, selectedIds)
  if (live.length !== 1) return null
  if (href !== null && !isLinkable(href)) return null
  const target = live[0]
  if ((target.link ?? null) === href) return null
  const changed = bump(target, { link: href })
  return elements.map((e) => (e.id === target.id ? changed : e))
}

/** Colours of a post-it note, the first being the default. */
export const STICKY_COLORS = ['#fff3a3', '#ffd1e8', '#c9f0ff'] as const

/** Side of a new post-it note, in scene units. */
const STICKY_SIZE = 200

/**
 * A post-it note for `convertToExcalidrawElements`: a plain rounded square with a solid fill, no
 * outline, no hand-drawn wobble and a slight tilt. It is an ordinary rectangle, so it moves,
 * resizes, takes text and opens in any Excalidraw. `tilt` is in radians.
 */
export function stickySkeleton(
  centerX: number,
  centerY: number,
  tilt = -0.03
): Record<string, unknown> {
  return {
    type: 'rectangle',
    x: centerX - STICKY_SIZE / 2,
    y: centerY - STICKY_SIZE / 2,
    width: STICKY_SIZE,
    height: STICKY_SIZE,
    angle: tilt,
    backgroundColor: STICKY_COLORS[0],
    strokeColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 1,
    roughness: 0,
    roundness: { type: 3 }
  }
}

/** True when nothing visible is on the canvas. */
export const isEmptyScene = (elements: readonly ExcalidrawElement[]): boolean =>
  !elements.some((e) => !e.isDeleted)

/** The result of reading a `.excalidraw` file. */
export type ParsedScene =
  | {
      ok: true
      elements: ExcalidrawElement[]
      appState: Record<string, unknown>
      files: Record<string, unknown>
    }
  | { ok: false }

export function parseScene(json: string): ParsedScene {
  try {
    const raw: unknown = JSON.parse(json)
    if (!raw || typeof raw !== 'object') return { ok: false }
    const scene = raw as Record<string, unknown>
    if (scene.type !== 'excalidraw' || !Array.isArray(scene.elements)) return { ok: false }
    const object = (v: unknown): Record<string, unknown> =>
      v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
    return {
      ok: true,
      elements: scene.elements as ExcalidrawElement[],
      appState: object(scene.appState),
      files: object(scene.files)
    }
  } catch {
    return { ok: false }
  }
}

/** Width and height that fit a new image into a box, never enlarging it. */
export function fitImage(
  width: number,
  height: number,
  box = 480
): { width: number; height: number } {
  const scale = Math.min(1, box / Math.max(width, height, 1))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  }
}
