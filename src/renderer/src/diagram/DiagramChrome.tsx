import { useEffect, useRef, useState } from 'react'
import { normalizeHref } from '../editor/linkCard'
import {
  FONT_SIZES,
  isLinkable,
  STICKY_COLORS,
  STROKE_WIDTHS,
  type StrokeStyle,
  type LinkView,
  type StylePatch,
  type StyleView,
  type ToolId
} from './scene'

interface ToolDef {
  id: ToolId
  label: string
  /** The number shortcut, shown under the icon. */
  key?: string
  icon: React.ReactNode
}

const icon = (children: React.ReactNode): React.ReactNode => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    {children}
  </svg>
)

const TOOLS: ToolDef[] = [
  {
    id: 'hand',
    label: 'Hand',
    icon: icon(
      <path d="M7 10V4.5a1 1 0 0 1 2 0V9m0-.5V3.5a1 1 0 0 1 2 0V9m0-4a1 1 0 0 1 2 0v4.5m0-2.5a1 1 0 0 1 2 0v4.5c0 3-2 5-5 5-2.5 0-3.5-1.2-5-3.5L3 11.500a1.1 1.1 0 0 1 1.8-1.200L7 12" />
    )
  },
  {
    id: 'selection',
    label: 'Select',
    key: '1',
    icon: icon(<path d="M4.5 3.5 15 8l-5 1.800L8 15z" />)
  },
  {
    id: 'rectangle',
    label: 'Rectangle',
    key: '2',
    icon: icon(<rect x="3.5" y="5" width="13" height="10" rx="1.8" />)
  },
  {
    id: 'diamond',
    label: 'Diamond',
    key: 'D',
    icon: icon(<path d="M10 3.500 16.500 10 10 16.500 3.500 10z" />)
  },
  {
    id: 'ellipse',
    label: 'Ellipse',
    key: 'O',
    icon: icon(<ellipse cx="10" cy="10" rx="6.800" ry="5" />)
  },
  {
    id: 'arrow',
    label: 'Arrow',
    key: '3',
    icon: icon(<path d="M4 16 16 4M8 4h8v8" />)
  },
  { id: 'line', label: 'Line', key: '4', icon: icon(<path d="M4 10h12" />) },
  { id: 'text', label: 'Text', key: '5', icon: icon(<path d="M4.5 5V4h11v1M10 4v12m-2 0h4" />) },
  {
    id: 'sticky',
    label: 'Post-it note',
    key: 'N',
    icon: icon(<path d="M4 4.500h12v7l-4.500 4H4zM11.500 16v-4.500H16" />)
  },
  {
    id: 'image',
    label: 'Insert image',
    key: '6',
    icon: icon(
      <>
        <rect x="3" y="4" width="14" height="12" rx="2" />
        <circle cx="7.5" cy="8.5" r="1.2" />
        <path d="m3.5 14.5 4-3.5 3 2.5 2.5-2 3.5 3" />
      </>
    )
  },
  {
    id: 'eraser',
    label: 'Eraser',
    key: '7',
    icon: icon(
      <path d="m8 16-4-4 7.5-7.500a1.5 1.5 0 0 1 2.1 0l1.9 1.900a1.5 1.5 0 0 1 0 2.100L9 16M8 16h8M6.5 9.500l4 4" />
    )
  }
]

const card = 'rounded-xl border border-neutral-200 bg-white shadow-[0_2px_10px_rgba(0,0,0,0.07)]'

export function DiagramToolbar({
  active,
  imageMenuOpen,
  onPick,
  imageMenu
}: {
  active: ToolId
  imageMenuOpen: boolean
  onPick: (tool: ToolId) => void
  /** The Insert image menu, shown under the image button. */
  imageMenu: React.ReactNode
}): React.JSX.Element {
  return (
    <div
      role="toolbar"
      aria-label="Diagram tools"
      className={`${card} flex items-center gap-1 p-1.5 @max-[420px]:flex-wrap @max-[420px]:justify-center`}
    >
      {TOOLS.map((tool) => {
        const on = tool.id === 'image' ? imageMenuOpen : tool.id === active
        return (
          <div key={tool.id} className="relative flex items-center">
            {tool.id === 'selection' && (
              <span className="mr-1 h-6 w-px bg-neutral-200 @max-[420px]:hidden" />
            )}
            <button
              type="button"
              title={tool.key ? `${tool.label} (${tool.key})` : `${tool.label} (H)`}
              aria-label={tool.label}
              aria-pressed={on}
              onClick={() => onPick(tool.id)}
              className={`relative flex h-9 w-8 items-center justify-center rounded-lg @[560px]:w-9 ${
                on ? 'bg-violet-100 text-violet-700' : 'text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              {tool.icon}
              {tool.key && (
                <span className="absolute bottom-0.5 right-1 text-[8px] leading-none text-neutral-500">
                  {tool.key}
                </span>
              )}
            </button>
            {tool.id === 'image' && imageMenu}
          </div>
        )
      })}
    </div>
  )
}

const STROKES = ['#1e1e1e', '#c7413a', '#1e7a4f', '#1c5fd6', '#b5541c']
const BACKGROUNDS = ['transparent', '#fde1de', '#e3f2e8', '#e6eefc', '#fdf0d0', ...STICKY_COLORS]

function Swatches({
  colors,
  value,
  label,
  onPick
}: {
  colors: string[]
  value: string
  label: string
  onPick: (color: string) => void
}): React.JSX.Element {
  return (
    <div className="flex flex-wrap gap-2">
      {colors.map((c) => {
        const on = c.toLowerCase() === value.toLowerCase()
        return (
          <button
            key={c}
            type="button"
            aria-label={`${label} ${c === 'transparent' ? 'none' : c}`}
            aria-pressed={on}
            onClick={() => onPick(c)}
            className={`h-6 w-6 rounded-md border ${
              on ? 'ring-2 ring-violet-500 ring-offset-1' : ''
            } ${c === 'transparent' ? 'border-neutral-300' : 'border-black/10'}`}
            style={{ backgroundColor: c === 'transparent' ? 'var(--cb-white)' : c }}
          />
        )
      })}
    </div>
  )
}

function Segmented<T extends string | number>({
  options,
  value,
  onPick,
  disabled
}: {
  options: { value: T; label: React.ReactNode; title: string }[]
  value: T
  onPick: (value: T) => void
  disabled?: boolean
}): React.JSX.Element {
  return (
    <div className="flex gap-1.5">
      {options.map((o) => {
        const on = o.value === value && !disabled
        return (
          <button
            key={String(o.value)}
            type="button"
            title={o.title}
            aria-label={o.title}
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onPick(o.value)}
            className={`flex h-8 w-8 items-center justify-center rounded-md border text-xs font-medium disabled:opacity-40 ${
              on
                ? 'border-violet-400 bg-violet-100 text-violet-700'
                : 'border-neutral-200 text-neutral-700 hover:bg-neutral-50'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

const lines = (d: string): React.ReactNode => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 14 14"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.3"
    strokeLinecap="round"
    aria-hidden
  >
    <path d={d} />
  </svg>
)

const dash = (d: string, dasharray?: string): React.ReactNode => (
  <svg width="22" height="14" viewBox="0 0 22 14" fill="none" stroke="currentColor" aria-hidden>
    <path d={d} strokeWidth="1.8" strokeLinecap="round" strokeDasharray={dasharray} />
  </svg>
)

const STROKE_STYLES: { value: StrokeStyle; title: string; label: React.ReactNode }[] = [
  { value: 'solid', title: 'Solid line', label: dash('M2 7h18') },
  { value: 'dashed', title: 'Dashed line', label: dash('M2 7h18', '5 3.500') },
  { value: 'dotted', title: 'Dotted line', label: dash('M2 7h18', '0.1 4') }
]

const STROKE_WIDTH_OPTIONS = Object.entries(STROKE_WIDTHS).map(([title, value]) => ({
  value: value as number,
  title: `${title} line`,
  label: (
    <svg width="18" height="14" viewBox="0 0 18 14" aria-hidden>
      <path d="M2 7h14" stroke="currentColor" strokeWidth={value * 1.2} strokeLinecap="round" />
    </svg>
  )
}))

const H_ALIGN = [
  { value: 'left', title: 'Align left', label: lines('M2 3h10M2 6h6M2 9h10M2 12h6') },
  { value: 'center', title: 'Align center', label: lines('M2 3h10M4 6h6M2 9h10M4 12h6') },
  { value: 'right', title: 'Align right', label: lines('M2 3h10M6 6h6M2 9h10M6 12h6') }
] as const

const V_ALIGN = [
  { value: 'top', title: 'Align top', label: lines('M2 2h10M7 12V5M4.5 7.5 7 5l2.5 2.5') },
  {
    value: 'middle',
    title: 'Align middle',
    label: lines('M2 7h10M7 2v3M7 12V9M5 4l2 2 2-2M5 10l2-2 2 2')
  },
  { value: 'bottom', title: 'Align bottom', label: lines('M2 12h10M7 2v7M4.5 6.5 7 9l2.5-2.5') }
] as const

/**
 * The link of the selected shape: an address field with Apply, and Remove when there is one. The
 * panel keys it by the link, so it starts afresh for each selection. Keys typed here are not for
 * the canvas, which would otherwise delete the shape on Backspace.
 */
function LinkSection({
  link,
  onLink
}: {
  link: LinkView
  onLink: (href: string | null) => void
}): React.JSX.Element {
  const [text, setText] = useState(link.href ?? '')
  const [invalid, setInvalid] = useState(false)

  const apply = (): void => {
    const href = normalizeHref(text)
    if (!href) {
      if (link.href) onLink(null)
      return
    }
    if (!isLinkable(href)) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    onLink(href)
  }

  return (
    <section>
      <div className="mb-2 text-xs font-medium text-neutral-500">Link</div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          apply()
        }}
        className="flex items-center gap-1.5"
      >
        <input
          value={text}
          disabled={!link.canLink}
          placeholder={link.canLink ? 'https://' : 'Select one shape'}
          aria-label="Link address"
          aria-invalid={invalid}
          onChange={(e) => {
            setText(e.target.value)
            setInvalid(false)
          }}
          onKeyDown={(e) => e.nativeEvent.stopPropagation()}
          onPaste={(e) => e.nativeEvent.stopPropagation()}
          className={`min-w-0 flex-1 rounded-md border px-2 py-1.5 text-sm outline-none focus:border-violet-400 disabled:bg-neutral-50 disabled:text-neutral-400 ${invalid ? 'border-red-400' : 'border-neutral-300'}`}
        />
        <button
          type="submit"
          disabled={!link.canLink}
          className="rounded-md bg-neutral-900 px-2.5 py-1.5 text-sm font-medium text-white disabled:opacity-40"
        >
          Apply
        </button>
      </form>
      {invalid && <div className="mt-1 text-xs text-red-600">Use a web or mail address.</div>}
      {link.href && (
        <button
          type="button"
          onClick={() => onLink(null)}
          className="mt-1.5 text-xs text-red-600 hover:underline"
        >
          Remove link
        </button>
      )}
    </section>
  )
}

/** The left panel of design 03: stroke, background, font size, text alignment and link. */
export function PropertiesPanel({
  style,
  link,
  onChange,
  onLink
}: {
  style: StyleView
  link: LinkView
  onChange: (patch: StylePatch) => void
  onLink: (href: string | null) => void
}): React.JSX.Element {
  const heading = 'mb-2 text-xs font-medium text-neutral-500'
  return (
    <aside
      aria-label="Properties"
      className={`${card} pointer-events-auto max-h-full w-[236px] @max-[420px]:w-[200px] space-y-4 overflow-y-auto p-4 text-sm`}
    >
      <section>
        <div className={heading}>Stroke</div>
        <Swatches
          colors={STROKES}
          value={style.strokeColor}
          label="Stroke"
          onPick={(strokeColor) => onChange({ strokeColor })}
        />
      </section>
      <section>
        <div className={heading}>Background</div>
        <Swatches
          colors={BACKGROUNDS}
          value={style.backgroundColor}
          label="Background"
          onPick={(backgroundColor) => onChange({ backgroundColor })}
        />
      </section>
      <section>
        <div className={heading}>Line style</div>
        <Segmented
          options={STROKE_STYLES}
          value={style.strokeStyle}
          onPick={(strokeStyle) => onChange({ strokeStyle })}
        />
      </section>
      <section>
        <div className={heading}>Line width</div>
        <Segmented
          options={STROKE_WIDTH_OPTIONS}
          value={style.strokeWidth}
          onPick={(strokeWidth) => onChange({ strokeWidth })}
        />
      </section>
      <section>
        <div className={heading}>Font size</div>
        <Segmented
          options={Object.entries(FONT_SIZES).map(([label, value]) => ({
            value,
            label,
            title: `Font size ${label}`
          }))}
          value={style.fontSize}
          onPick={(fontSize) => onChange({ fontSize })}
        />
      </section>
      <section>
        <div className={heading}>Text align: horizontal</div>
        <Segmented
          options={[...H_ALIGN]}
          value={style.textAlign}
          onPick={(textAlign) => onChange({ textAlign })}
        />
      </section>
      <section>
        <div className={heading}>Text align: vertical</div>
        <Segmented
          options={[...V_ALIGN]}
          value={style.verticalAlign}
          disabled={!style.hasContainerText}
          onPick={(verticalAlign) => onChange({ verticalAlign })}
        />
      </section>
      <LinkSection key={`${link.canLink}:${link.href ?? ''}`} link={link} onLink={onLink} />
    </aside>
  )
}

const UndoIcon = (): React.JSX.Element =>
  lines('M5 3 2.5 5.5 5 8M2.5 5.500H8a3.5 3.5 0 0 1 0 7H5') as React.JSX.Element
const RedoIcon = (): React.JSX.Element =>
  lines('M9 3l2.5 2.500L9 8M11.5 5.500H6a3.5 3.5 0 0 0 0 7h3') as React.JSX.Element

/** Bottom left: zoom out, percent, zoom in, and next to it undo and redo. */
export function ZoomUndoControls({
  zoom,
  onZoom,
  onUndo,
  onRedo
}: {
  zoom: number
  onZoom: (direction: 1 | -1) => void
  onUndo: () => void
  onRedo: () => void
}): React.JSX.Element {
  const button =
    'flex h-8 w-8 items-center justify-center rounded-lg text-neutral-700 hover:bg-neutral-100'
  return (
    <div className="flex items-center gap-2">
      <div className={`${card} flex items-center p-1`}>
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          className={button}
          onClick={() => onZoom(-1)}
        >
          −
        </button>
        <span className="w-12 text-center text-sm tabular-nums" aria-live="polite">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          className={button}
          onClick={() => onZoom(1)}
        >
          +
        </button>
      </div>
      <div className={`${card} flex items-center p-1`}>
        <button
          type="button"
          aria-label="Undo"
          title="Undo (Ctrl Z)"
          className={button}
          onClick={onUndo}
        >
          <UndoIcon />
        </button>
        <button
          type="button"
          aria-label="Redo"
          title="Redo (Ctrl Shift Z)"
          className={button}
          onClick={onRedo}
        >
          <RedoIcon />
        </button>
      </div>
    </div>
  )
}

/** The Insert image menu from design 06, shown under the toolbar's image button. */
export function InsertImageMenu({
  onUpload,
  onPaste,
  onClose
}: {
  onUpload: () => void
  onPaste: () => void
  onClose: () => void
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onDown = (e: MouseEvent): void => {
      const target = e.target as HTMLElement
      // A click on the image button itself is handled by the button (it toggles the menu).
      if (!ref.current?.contains(target) && !target.closest('[aria-label="Insert image"]'))
        onClose()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const item = 'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-neutral-100'
  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Insert image"
      className="absolute left-1/2 top-12 z-30 w-[300px] -translate-x-1/2 rounded-xl border border-neutral-200 bg-white p-1.5 shadow-xl"
    >
      <button role="menuitem" className={item} onClick={onUpload}>
        <span className="text-neutral-600">{lines('M7 10V2.500M4 5l3-3 3 3M2.5 12h9')}</span>
        <span>
          <span className="block text-[15px] font-medium text-neutral-900">
            Upload from computer
          </span>
          <span className="block text-xs text-neutral-500">PNG, JPG, GIF, WebP, SVG</span>
        </span>
      </button>
      <button role="menuitem" className={item} onClick={onPaste}>
        <span className="text-neutral-600">{lines('M4.5 2.500h5v1.500h-5zM3.5 3.500v8h7v-8')}</span>
        <span>
          <span className="block text-[15px] font-medium text-neutral-900">
            Paste from clipboard
          </span>
          <span className="block text-xs text-neutral-500">
            Or press Ctrl V anywhere on the canvas
          </span>
        </span>
      </button>
    </div>
  )
}
