import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { useEffect, useState } from 'react'
import { FullscreenViewer } from './FullscreenViewer'
import { LANGUAGES, MERMAID, isPlainText, languageLabel } from './languages'
import { renderMermaid, type RenderedDiagram } from './mermaidRender'
import { useLayoutStore } from '../store/layoutStore'

type Result = { key: string; diagram: RenderedDiagram } | { key: string; error: string }

/** The PDF print route is always light (see applyTheme), so ask the page, not the setting. */
const pageIsDark = (): boolean => document.documentElement.classList.contains('dark')

/**
 * A code block with a language dropdown and Copy button (design 02). For `mermaid` it also has a
 * Code / Preview toggle and Fullscreen, and a syntax error shows inline in Preview.
 */
export function CodeBlockView({ node, updateAttributes }: NodeViewProps): React.JSX.Element {
  const stored = (node.attrs.language as string | null) ?? ''
  const language = isPlainText(stored) ? '' : stored
  const isMermaid = language === MERMAID
  const code = node.textContent
  const [mode, setMode] = useState<'code' | 'preview'>(code.trim() ? 'preview' : 'code')
  const [copied, setCopied] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const previewing = isMermaid && mode === 'preview'

  // Re-render when the colour mode changes, so the diagram matches the page.
  const theme = useLayoutStore((s) => s.theme)

  // Render when the preview is open and the source or mode changed. `result` is tagged with what
  // it was rendered from, so a stale one is never shown for new code or the other mode.
  const key = `${theme}\n${code}`
  useEffect(() => {
    if (!previewing) return
    let live = true
    renderMermaid(code, pageIsDark()).then(
      (diagram) => live && setResult({ key, diagram }),
      (error: Error) => live && setResult({ key, error: error.message })
    )
    return () => {
      live = false
    }
  }, [previewing, code, key])

  const current = result && result.key === key ? result : null
  const known = LANGUAGES.some((l) => l.value === language)

  const copy = (): void => {
    void navigator.clipboard.writeText(code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  const tab = (value: 'code' | 'preview', label: string): React.JSX.Element => (
    <button
      type="button"
      aria-pressed={mode === value}
      onClick={() => setMode(value)}
      className={`rounded-md px-2 py-0.5 ${mode === value ? 'bg-white shadow-sm' : 'hover:text-neutral-900'}`}
    >
      {label}
    </button>
  )

  return (
    <NodeViewWrapper className="code-block overflow-hidden rounded-xl bg-[var(--cb-code-block)]">
      <div
        contentEditable={false}
        className="code-header flex items-center justify-between px-5 pt-3.5 text-[13px] text-neutral-600"
      >
        <label className="flex items-center gap-1">
          <span className="sr-only">Language</span>
          <select
            value={language}
            onChange={(e) => updateAttributes({ language: e.target.value || null })}
            className="cursor-pointer rounded bg-transparent py-0.5 outline-none [field-sizing:content] hover:text-neutral-900"
          >
            <option value="">Plain text</option>
            {!known && language && <option value={language}>{languageLabel(language)}</option>}
            {LANGUAGES.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-center gap-2">
          {isMermaid && (
            <>
              <span className="flex items-center gap-0.5 rounded-lg bg-neutral-200/60 p-0.5">
                {tab('code', 'Code')}
                {tab('preview', 'Preview')}
              </span>
              <button
                type="button"
                disabled={!current || 'error' in current}
                onClick={() => setFullscreen(true)}
                className="rounded-md px-2 py-0.5 hover:text-neutral-900 disabled:opacity-40"
              >
                ⛶ Fullscreen
              </button>
            </>
          )}
          {!isMermaid && (
            <button
              type="button"
              onClick={copy}
              className="rounded-md px-2 py-0.5 hover:text-neutral-900"
            >
              {copied ? '✓ Copied' : '⧉ Copy'}
            </button>
          )}
        </div>
      </div>

      {/* The editable code stays mounted so ProseMirror keeps its content; it is only hidden. */}
      <pre className={previewing ? 'hidden' : 'code-pre'}>
        <NodeViewContent<'code'> as="code" />
      </pre>

      {previewing && (
        <div contentEditable={false} className="flex min-h-24 justify-center overflow-auto p-6">
          {!current && (
            <span data-mermaid-rendering className="text-sm text-neutral-400">
              Rendering...
            </span>
          )}
          {current && 'error' in current && (
            <div role="alert" className="w-full rounded-lg bg-red-50 p-3 text-sm text-red-700">
              <b>Mermaid error</b>
              <pre className="mt-1 whitespace-pre-wrap font-mono text-xs">{current.error}</pre>
            </div>
          )}
          {current && 'diagram' in current && (
            <div dangerouslySetInnerHTML={{ __html: current.diagram.svg }} />
          )}
        </div>
      )}

      {fullscreen && current && 'diagram' in current && (
        <FullscreenViewer title="Mermaid diagram" onClose={() => setFullscreen(false)}>
          <div
            className="rounded-lg bg-white p-6"
            style={{ width: Math.min(current.diagram.width + 48, window.innerWidth * 0.9) }}
            dangerouslySetInnerHTML={{
              __html: current.diagram.svg.replace(/^<svg/, '<svg style="width:100%;height:auto"')
            }}
          />
        </FullscreenViewer>
      )}
    </NodeViewWrapper>
  )
}
