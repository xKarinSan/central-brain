import '../diagram/assets'
import {
  CaptureUpdateAction,
  Excalidraw,
  convertToExcalidrawElements,
  exportToSvg,
  getSceneVersion,
  serializeAsJSON
} from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type {
  AppState,
  BinaryFileData,
  BinaryFiles,
  ExcalidrawImperativeAPI
} from '@excalidraw/excalidraw/types'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { DiagramContent, DiagramExportFormat } from '@shared/api'
import { BookmarkButton } from '../components/BookmarkButton'
import { CopyLinkButton } from '../components/CopyLinkButton'
import { ExportDialog, type ExportOption } from '../components/ExportDialog'
import { isSandbox } from '../lib/sandbox'
import { CheckIcon, CopyIcon, DownloadIcon, HomeIcon, TrashIcon } from '../components/Icons'
import {
  DiagramToolbar,
  InsertImageMenu,
  PropertiesPanel,
  ZoomUndoControls
} from '../diagram/DiagramChrome'
import { bindLooseArrows, snapToPivots } from '../diagram/binding'
import { IMAGE_TYPES, loadImage, readClipboardImage } from '../diagram/images'
import { useLayoutStore } from '../store/layoutStore'
import {
  applyLink,
  applyStyle,
  fitImage,
  isEmptyScene,
  linkView,
  parseScene,
  stickySkeleton,
  styleView,
  TOOL_IDS,
  TOOL_KEYS,
  type LinkView,
  type StylePatch,
  type StyleView,
  type ToolId
} from '../diagram/scene'
import { exportImage } from '../diagram/exportImage'
import { useItemActions } from '../hooks/useItemActions'
import { useTabsStore } from '../store/tabsStore'
import { useVaultStore } from '../store/vaultStore'

/** Quiet time after the last change before the diagram is written to disk. */
const AUTOSAVE_MS = 1000
/** Thumbnails above this size drop their images, so Home stays light. */
const MAX_THUMBNAIL_CHARS = 1_500_000

type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error'

const EXPORT_OPTIONS: ExportOption<DiagramExportFormat>[] = [
  {
    format: 'excalidraw',
    name: '.excalidraw',
    detail: 'Editable scene file',
    badge: 'EX',
    badgeClass: 'bg-violet-100 text-violet-700'
  },
  {
    format: 'png',
    name: 'PNG image',
    detail: 'Whole canvas, white background',
    badge: 'PNG',
    badgeClass: 'bg-emerald-50 text-emerald-700'
  }
]

/** Everything the toolbar, panel and header read from the canvas. Compared before re-rendering. */
interface Snapshot {
  tool: ToolId | null
  zoom: number
  style: StyleView
  link: LinkView
  empty: boolean
}

function snapshotOf(elements: readonly ExcalidrawElement[], appState: AppState): Snapshot {
  const selected = new Set(
    Object.entries(appState.selectedElementIds)
      .filter(([, on]) => on)
      .map(([id]) => id)
  )
  const type = appState.activeTool.type
  return {
    tool: TOOL_IDS.has(type) ? (type as ToolId) : null,
    zoom: appState.zoom.value,
    style: styleView(elements, selected, appState),
    link: linkView(elements, selected),
    empty: isEmptyScene(elements)
  }
}

/** The scene as a small SVG for the Home cards, or null for an empty canvas. */
async function makeThumbnail(
  elements: readonly ExcalidrawElement[],
  files: BinaryFiles
): Promise<string | null> {
  const live = elements.filter((e) => !e.isDeleted)
  if (live.length === 0) return null
  const render = async (list: ExcalidrawElement[], fileMap: BinaryFiles): Promise<string> => {
    const svg = await exportToSvg({
      elements: list as never,
      appState: {
        exportBackground: true,
        viewBackgroundColor: '#ffffff',
        exportWithDarkMode: false
      },
      files: fileMap,
      exportPadding: 16,
      skipInliningFonts: true
    })
    return new XMLSerializer().serializeToString(svg)
  }
  const full = await render(live, files)
  if (full.length <= MAX_THUMBNAIL_CHARS) return full
  const plain = live.filter((e) => e.type !== 'image')
  return plain.length > 0 ? render(plain, {}) : null
}

export function DiagramPage(): React.JSX.Element {
  const { id = '' } = useParams()
  // Tagged with the id it was loaded for, so navigating shows nothing stale and needs no reset.
  const [loaded, setLoaded] = useState<{ id: string; diagram: DiagramContent | null } | null>(null)

  useEffect(() => {
    let live = true
    window.api.diagram
      .read(id)
      .then((diagram) => live && setLoaded({ id, diagram }))
      .catch(() => live && setLoaded({ id, diagram: null }))
    return () => {
      live = false
    }
  }, [id])

  if (loaded?.id !== id) return <div />
  if (!loaded.diagram)
    return <div className="px-24 py-14 text-neutral-500">This diagram could not be found.</div>
  return <DiagramView key={id} diagram={loaded.diagram} />
}

function DiagramView({ diagram }: { diagram: DiagramContent }): React.JSX.Element {
  const parsed = useMemo(() => parseScene(diagram.json), [diagram.json])
  if (!parsed.ok) return <DamagedDiagram id={diagram.id} name={diagram.name} />
  return <Canvas diagram={diagram} parsed={parsed} />
}

function DamagedDiagram({ id, name }: { id: string; name: string }): React.JSX.Element {
  return (
    <div className="mx-auto max-w-xl px-8 py-24">
      <h1 className="text-xl font-semibold">“{name}” could not be opened</h1>
      <p className="mt-2 text-neutral-600">
        The file is not a valid Excalidraw scene. It has not been changed. You can look at it, or
        fix it, in the folder.
      </p>
      <div className="mt-6 flex gap-3">
        {!isSandbox && (
          <button
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700"
            onClick={() => void window.api.vault.revealInFolder(id)}
          >
            Show file in folder
          </button>
        )}
        <Link
          to="/"
          className="rounded-lg border border-neutral-200 px-4 py-2 text-sm hover:bg-neutral-50"
        >
          Back to Home
        </Link>
      </div>
    </div>
  )
}

function Canvas({
  diagram,
  parsed
}: {
  diagram: DiagramContent
  parsed: Extract<ReturnType<typeof parseScene>, { ok: true }>
}): React.JSX.Element {
  const navigate = useNavigate()
  const refresh = useVaultStore((s) => s.refresh)
  const { duplicate } = useItemActions()
  const id = diagram.id
  const [name, setName] = useState(diagram.name)
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [imageMenuOpen, setImageMenuOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const api = useRef<ExcalidrawImperativeAPI | null>(null)
  // Excalidraw draws its own dark mode; exports stay light (exportWithDarkMode is off).
  const theme = useLayoutStore((s) => s.theme)
  const surface = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => () => clearTimeout(noticeTimer.current), [])

  const showNotice = useCallback((text: string, error = false): void => {
    clearTimeout(noticeTimer.current)
    setNotice({ text, error })
    noticeTimer.current = setTimeout(() => setNotice(null), 4000)
  }, [])

  // What the next save writes.
  const latest = useRef<{
    elements: readonly ExcalidrawElement[]
    appState: AppState | null
    files: BinaryFiles
  }>({ elements: parsed.elements, appState: null, files: parsed.files as BinaryFiles })
  const signature = useRef<string | null>(null)
  const nameRef = useRef(diagram.name)
  const sceneDirty = useRef(false)
  const dirty = useRef(false)
  const nameDirty = useRef(false)
  const lastSnapshot = useRef('')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const flush = useCallback(
    async (closing = false): Promise<void> => {
      clearTimeout(timer.current)
      if (!dirty.current) return
      const { elements, appState, files } = latest.current
      if (!appState) return
      dirty.current = false
      const sendName = nameDirty.current && nameRef.current.trim() !== ''
      // A closing window is gone before a thumbnail is drawn, and the save would never be sent. The
      // old thumbnail is kept, and the next edit draws a new one.
      const withScene = sceneDirty.current && !closing
      nameDirty.current = false
      sceneDirty.current = false
      setStatus('saving')
      try {
        // The file always has a white background, so it looks right in any Excalidraw. The canvas
        // itself is see-through to show the dots behind it.
        const json = serializeAsJSON(
          elements as never,
          { ...appState, viewBackgroundColor: '#ffffff' },
          files,
          'local'
        )
        let thumbnail: string | null | undefined
        if (withScene) thumbnail = await makeThumbnail(elements, files).catch(() => undefined)
        await window.api.diagram.save(
          id,
          json,
          sendName ? nameRef.current.trim() : undefined,
          thumbnail
        )
        if (!dirty.current) setStatus('saved')
        if (sendName) void refresh()
      } catch {
        dirty.current = true
        nameDirty.current ||= sendName
        sceneDirty.current ||= withScene
        setStatus('error')
      }
    },
    [id, refresh]
  )

  const schedule = useCallback((): void => {
    dirty.current = true
    setStatus('dirty')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), AUTOSAVE_MS)
  }, [flush])

  // Flush on navigation (unmount) and when the window closes.
  useEffect(() => {
    const onUnload = (): void => void flush(true)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      void flush()
    }
  }, [flush])

  // Arrow ends bound to a shape stay on its pivots (see diagram/binding.ts). Excalidraw moves them
  // along with the shape in its own way, so after each change they are put back. An arrow being
  // dragged by hand is left alone until the pointer is released.
  const pointerDown = useRef(false)
  const pivotTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const schedulePivotSnap = useCallback((): void => {
    if (pivotTimer.current !== undefined) return
    pivotTimer.current = setTimeout(() => {
      pivotTimer.current = undefined
      const a = api.current
      if (!a) return
      const state = a.getAppState()
      if (state.newElement || state.multiElement || state.editingLinearElement) return
      const skip = pointerDown.current
        ? new Set(
            Object.entries(state.selectedElementIds)
              .filter(([, on]) => on)
              .map(([key]) => key)
          )
        : undefined
      const elements = snapToPivots(a.getSceneElements(), skip)
      if (elements)
        a.updateScene({ elements: elements as never, captureUpdate: CaptureUpdateAction.NEVER })
    }, 0)
  }, [])
  useEffect(() => () => clearTimeout(pivotTimer.current), [])

  const onChange = useCallback(
    (elements: readonly ExcalidrawElement[], appState: AppState, files: BinaryFiles): void => {
      latest.current = { elements, appState, files }

      // The dot grid follows the canvas as it is scrolled and zoomed.
      const el = surface.current
      if (el) {
        const size = 14 * appState.zoom.value
        el.style.backgroundSize = `${size}px ${size}px`
        el.style.backgroundPosition = `${appState.scrollX * appState.zoom.value}px ${appState.scrollY * appState.zoom.value}px`
      }

      // Only a change to the drawing saves. Scrolling, zooming and selecting leave it alone.
      const next = `${getSceneVersion(elements as never)}:${Object.keys(files).length}`
      if (signature.current === null) signature.current = next
      else if (signature.current !== next) {
        signature.current = next
        sceneDirty.current = true
        schedule()
      }

      const snapshot = snapshotOf(elements, appState)
      const key = JSON.stringify(snapshot)
      if (key !== lastSnapshot.current) {
        lastSnapshot.current = key
        setSnap(snapshot)
      }

      schedulePivotSnap()
    },
    [schedule, schedulePivotSnap]
  )

  // ---- tools ----

  /** Drops a post-it note in the middle of the view and selects it (double-click to type). */
  const addSticky = useCallback((): void => {
    const a = api.current
    if (!a) return
    const state = a.getAppState()
    const cx = -state.scrollX + state.width / 2 / state.zoom.value
    const cy = -state.scrollY + state.height / 2 / state.zoom.value
    const [element] = convertToExcalidrawElements([stickySkeleton(cx, cy) as never])
    a.updateScene({
      elements: [...a.getSceneElements(), element] as never,
      appState: { selectedElementIds: { [element.id]: true } } as never,
      captureUpdate: CaptureUpdateAction.IMMEDIATELY
    })
    a.setActiveTool({ type: 'selection' })
  }, [])

  const pickTool = useCallback(
    (tool: ToolId): void => {
      if (tool === 'image') {
        setImageMenuOpen((open) => !open)
        return
      }
      setImageMenuOpen(false)
      if (tool === 'sticky') addSticky()
      else api.current?.setActiveTool({ type: tool })
    },
    [addSticky]
  )

  // The toolbar's digit shortcuts. They run before Excalidraw's own, whose digits differ.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      const tool = TOOL_KEYS[e.key.toLowerCase()]
      if (!tool) return
      e.preventDefault()
      e.stopPropagation()
      pickTool(tool)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [pickTool])

  // Excalidraw glues an arrow to a shape only when its end is dropped on the outline. After the
  // pointer is released, an end that sits inside a shape is bound to its nearest pivot too. Holding Ctrl (Cmd on Mac) leaves the ends loose, as in Excalidraw.
  useEffect(() => {
    let down: { x: number; y: number } | null = null
    const onDown = (e: PointerEvent): void => {
      down = { x: e.clientX, y: e.clientY }
      pointerDown.current = true
    }
    const onUp = (e: PointerEvent): void => {
      const start = down
      down = null
      pointerDown.current = false
      schedulePivotSnap()
      // A plain click only selects; an arrow is bound after it was drawn or dragged.
      if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) < 3) return
      if (e.ctrlKey || e.metaKey) return
      // Let Excalidraw finish its own pointer-up (it ends the arrow being drawn) first.
      setTimeout(() => {
        const a = api.current
        if (!a) return
        const state = a.getAppState()
        // An arrow still being drawn or edited point by point is not finished.
        if (state.newElement || state.multiElement || state.editingLinearElement) return
        const selected = new Set(
          Object.entries(state.selectedElementIds)
            .filter(([, on]) => on)
            .map(([key]) => key)
        )
        if (selected.size === 0) return
        const elements = bindLooseArrows(a.getSceneElements(), selected)
        if (elements)
          a.updateScene({
            elements: elements as never,
            captureUpdate: CaptureUpdateAction.IMMEDIATELY
          })
      }, 0)
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('pointerup', onUp, true)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('pointerup', onUp, true)
    }
  }, [schedulePivotSnap])

  // ---- properties ----

  const changeStyle = useCallback((patch: StylePatch): void => {
    const a = api.current
    if (!a) return
    const state = a.getAppState()
    const defaults: Partial<AppState> = {}
    if (patch.strokeColor) defaults.currentItemStrokeColor = patch.strokeColor
    if (patch.backgroundColor) defaults.currentItemBackgroundColor = patch.backgroundColor
    if (patch.fontSize) defaults.currentItemFontSize = patch.fontSize
    if (patch.textAlign) defaults.currentItemTextAlign = patch.textAlign
    if (patch.strokeStyle) defaults.currentItemStrokeStyle = patch.strokeStyle
    if (patch.strokeWidth) defaults.currentItemStrokeWidth = patch.strokeWidth
    const selected = new Set(
      Object.entries(state.selectedElementIds)
        .filter(([, on]) => on)
        .map(([key]) => key)
    )
    const elements = applyStyle(a.getSceneElements() as never, selected, patch)
    a.updateScene({
      ...(elements ? { elements: elements as never } : {}),
      appState: defaults as never,
      captureUpdate: CaptureUpdateAction.IMMEDIATELY
    })
  }, [])

  const changeLink = useCallback((href: string | null): void => {
    const a = api.current
    if (!a) return
    const selected = new Set(
      Object.entries(a.getAppState().selectedElementIds)
        .filter(([, on]) => on)
        .map(([key]) => key)
    )
    const elements = applyLink(a.getSceneElements() as never, selected, href)
    if (elements)
      a.updateScene({ elements: elements as never, captureUpdate: CaptureUpdateAction.IMMEDIATELY })
  }, [])

  // ---- zoom, undo, redo ----

  const zoomBy = useCallback((direction: 1 | -1): void => {
    const a = api.current
    if (!a) return
    const state = a.getAppState()
    const old = state.zoom.value
    const value = Math.min(4, Math.max(0.1, Math.round((old + direction * 0.1) * 100) / 100))
    // Keep the middle of the view where it is.
    a.updateScene({
      appState: {
        zoom: { value: value as never },
        scrollX: state.scrollX + (state.width / 2) * (1 / value - 1 / old),
        scrollY: state.scrollY + (state.height / 2) * (1 / value - 1 / old)
      } as never
    })
  }, [])

  // Excalidraw has no undo or redo call, so the shortcut it listens for is sent to it.
  const sendKey = useCallback((shift: boolean): void => {
    const mac = /Mac/i.test(navigator.platform)
    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: shift ? 'Z' : 'z',
        code: 'KeyZ',
        ctrlKey: !mac,
        metaKey: mac,
        shiftKey: shift,
        bubbles: true,
        cancelable: true
      })
    )
  }, [])

  // ---- images ----

  const insertImage = useCallback(
    async (blob: Blob): Promise<void> => {
      const a = api.current
      if (!a) return
      try {
        const image = await loadImage(blob)
        const fileId = crypto.randomUUID()
        const size = fitImage(image.width, image.height)
        const state = a.getAppState()
        const cx = -state.scrollX + state.width / 2 / state.zoom.value
        const cy = -state.scrollY + state.height / 2 / state.zoom.value
        const [element] = convertToExcalidrawElements([
          {
            type: 'image',
            fileId: fileId as never,
            status: 'saved',
            x: cx - size.width / 2,
            y: cy - size.height / 2,
            width: size.width,
            height: size.height
          }
        ])
        a.updateScene({
          elements: [...a.getSceneElements(), element] as never,
          appState: { selectedElementIds: { [element.id]: true } } as never,
          captureUpdate: CaptureUpdateAction.IMMEDIATELY
        })
        const file: BinaryFileData = {
          id: fileId as never,
          dataURL: image.dataURL as never,
          mimeType: image.mimeType as never,
          created: Date.now()
        }
        a.addFiles([file])
      } catch (err) {
        showNotice(err instanceof Error ? err.message : 'The image could not be added', true)
      }
    },
    [showNotice]
  )

  const pasteFromClipboard = async (): Promise<void> => {
    setImageMenuOpen(false)
    try {
      const blob = await readClipboardImage()
      if (blob) await insertImage(blob)
      else showNotice('There is no image on the clipboard', true)
    } catch {
      showNotice('Clipboard not available. Press Ctrl V on the canvas instead.', true)
    }
  }

  // ---- page actions ----

  const moveToTrash = async (): Promise<void> => {
    await flush()
    await window.api.vault.trash(id)
    await refresh()
    useTabsStore.getState().closeFor(`/diagram/${id}`)
    navigate('/')
  }

  const duplicateDiagram = async (): Promise<void> => {
    await flush() // the copy is made from what is on disk, so save pending edits first
    await duplicate({ id, kind: 'diagram' })
  }

  const runExport = async (format: DiagramExportFormat): Promise<void> => {
    setExportOpen(false)
    const a = api.current
    if (!a) return
    await flush() // the file on disk is what gets exported, so save pending edits first
    showNotice('Exporting...')
    try {
      let png: Uint8Array | undefined
      if (format === 'png') {
        const blob = await exportImage(
          {
            elements: a.getSceneElements().filter((e) => !e.isDeleted) as never,
            appState: a.getAppState(),
            files: a.getFiles()
          },
          'image/png'
        )
        png = new Uint8Array(await blob.arrayBuffer())
      }
      const result = await window.api.diagram.export(id, format, png)
      if (result.status === 'saved') showNotice(`Exported ${result.fileName}`)
      else setNotice(null) // the Save As dialog was cancelled
    } catch {
      showNotice('Export failed', true)
    }
  }

  const empty = snap?.empty ?? isEmptyScene(parsed.elements)
  const displayName = name.trim() || 'Untitled'
  const onFile = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0]
    e.target.value = ''
    setImageMenuOpen(false)
    if (file) void insertImage(file)
  }

  // @container: the top bar changes with the width of this page, not of the window, since the
  // sidebar takes part of it. Below 860px the tools drop to a row of their own; below 1180px the
  // buttons show their icons only.
  return (
    <div className="cb-diagram @container relative h-full w-full overflow-hidden bg-white">
      <div
        ref={surface}
        className="absolute inset-0"
        style={{
          backgroundImage: 'radial-gradient(circle, var(--cb-dots) 1px, transparent 1px)',
          backgroundSize: '14px 14px'
        }}
      >
        <Excalidraw
          excalidrawAPI={(a) => (api.current = a)}
          theme={theme}
          initialData={{
            elements: parsed.elements as never,
            appState: {
              ...parsed.appState,
              collaborators: new Map(),
              viewBackgroundColor: 'transparent'
            } as never,
            files: parsed.files as BinaryFiles,
            scrollToContent: !('scrollX' in parsed.appState)
          }}
          onChange={onChange}
          onLinkOpen={(element, event) => {
            // Excalidraw opens about:blank and sets the URL afterwards, which the main process
            // denies. Open the real address ourselves; main only lets http(s) and mailto out.
            event.preventDefault()
            if (element.link) window.open(element.link, '_blank', 'noopener')
          }}
          handleKeyboardGlobally
          autoFocus
          UIOptions={{
            canvasActions: {
              changeViewBackgroundColor: false,
              clearCanvas: false,
              export: false,
              loadScene: false,
              saveToActiveFile: false,
              saveAsImage: false,
              toggleTheme: false
            },
            tools: { image: true }
          }}
        />
      </div>

      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-4 p-3.5 @max-[420px]:flex-wrap @max-[420px]:gap-2">
        <div className="pointer-events-auto flex max-w-[calc(100%-220px)] @max-[420px]:max-w-full min-w-[170px] items-center gap-2.5 @[560px]:min-w-[240px] @[1000px]:max-w-[calc(50%-250px)]">
          <Link
            to="/"
            aria-label="Home"
            title="Home"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-700 shadow-sm hover:bg-neutral-50"
          >
            <HomeIcon className="h-4 w-4" />
          </Link>
          <input
            value={name}
            placeholder="Untitled"
            aria-label="Diagram name"
            maxLength={120}
            onChange={(e) => {
              setName(e.target.value)
              nameRef.current = e.target.value
              nameDirty.current = true
              schedule()
            }}
            onBlur={() => {
              if (name.trim() === '') {
                setName(diagram.name)
                nameRef.current = diagram.name
              }
            }}
            onKeyDown={(e) => {
              e.nativeEvent.stopPropagation() // typing here is not for the canvas
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            onPaste={(e) => e.nativeEvent.stopPropagation()}
            className="h-10 w-28 @[560px]:w-44 rounded-xl border border-neutral-200 bg-white px-3 text-sm font-semibold shadow-sm outline-none placeholder:text-neutral-400 focus:border-violet-400"
          />
          <span
            role="status"
            className={`flex min-w-0 items-center gap-1.5 truncate text-xs ${
              notice?.error || status === 'error' ? 'text-red-600' : 'text-neutral-500'
            }`}
          >
            {notice ? (
              notice.text
            ) : status === 'saved' ? (
              <>
                <CheckIcon />
                <span className="truncate">Saved · {displayName}.excalidraw</span>
              </>
            ) : (
              {
                dirty: 'Unsaved changes',
                saving: 'Saving...',
                error: 'Save failed'
              }[status]
            )}
          </span>
        </div>
        <div className="pointer-events-auto ml-auto flex shrink-0 items-center gap-2.5">
          <BookmarkButton
            id={id}
            labelClassName="hidden @[1600px]:inline"
            className="h-10 justify-center rounded-xl border border-neutral-200 bg-white px-3 text-sm text-neutral-800 shadow-sm hover:bg-neutral-50 @[1600px]:px-3.5"
          />
          <CopyLinkButton
            type="diagram"
            id={id}
            labelClassName="hidden"
            className="h-10 justify-center rounded-xl border border-neutral-200 bg-white px-3 text-sm text-neutral-800 shadow-sm hover:bg-neutral-50"
          />
          <button
            aria-label="Duplicate"
            title="Duplicate"
            className="flex h-10 items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 text-sm text-neutral-800 shadow-sm hover:bg-neutral-50 @[1600px]:px-3.5"
            onClick={() => void duplicateDiagram()}
          >
            <CopyIcon /> <span className="hidden @[1600px]:inline">Duplicate</span>
          </button>
          <button
            aria-label="Move to trash"
            title="Move to trash"
            className="flex h-10 items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 text-sm text-neutral-800 shadow-sm hover:bg-neutral-50 @[1600px]:px-3.5"
            onClick={() => void moveToTrash()}
          >
            <TrashIcon /> <span className="hidden @[1600px]:inline">Move to trash</span>
          </button>
          <button
            disabled={empty}
            aria-label="Export"
            title={empty ? 'Draw something to export it' : 'Export'}
            className="flex h-10 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-indigo-600 @[1600px]:px-4"
            onClick={() => setExportOpen(true)}
          >
            <DownloadIcon /> <span className="hidden @[1600px]:inline">Export</span>
          </button>
        </div>
      </header>

      <div className="pointer-events-none absolute inset-x-0 top-[66px] z-20 flex justify-center px-3.5 @[1000px]:top-3.5 @max-[420px]:top-[112px]">
        <div className="pointer-events-auto max-w-full">
          <DiagramToolbar
            active={snap?.tool ?? 'selection'}
            imageMenuOpen={imageMenuOpen}
            onPick={pickTool}
            imageMenu={
              imageMenuOpen && (
                <InsertImageMenu
                  onUpload={() => fileInput.current?.click()}
                  onPaste={() => void pasteFromClipboard()}
                  onClose={() => setImageMenuOpen(false)}
                />
              )
            }
          />
        </div>
      </div>

      {snap && (
        <div className="pointer-events-none absolute bottom-[72px] left-3.5 top-[126px] z-20 flex flex-col @[1000px]:top-[72px] @max-[420px]:top-[210px]">
          <PropertiesPanel
            style={snap.style}
            link={snap.link}
            onChange={changeStyle}
            onLink={changeLink}
          />
        </div>
      )}

      <div className="absolute bottom-3.5 left-3.5 z-20">
        <ZoomUndoControls
          zoom={snap?.zoom ?? 1}
          onZoom={zoomBy}
          onUndo={() => sendKey(false)}
          onRedo={() => sendKey(true)}
        />
      </div>

      <input
        ref={fileInput}
        type="file"
        accept={IMAGE_TYPES.join(',')}
        className="hidden"
        onChange={onFile}
      />
      {exportOpen && (
        <ExportDialog
          title={displayName}
          options={EXPORT_OPTIONS}
          onChoose={(format) => void runExport(format)}
          onClose={() => setExportOpen(false)}
        />
      )}
    </div>
  )
}
