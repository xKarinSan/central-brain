import { useEffect, useRef, useState } from 'react'
import { useImportDiagram } from '../hooks/useImportDiagram'

/**
 * A button that asks whether to import files or a folder, then starts the import. The menu is
 * placed with fixed coordinates so a scrolling list cannot clip it.
 */
export function ImportDiagramMenu({
  className,
  label,
  children
}: {
  className: string
  label: string
  children: React.ReactNode
}): React.JSX.Element {
  const importDiagram = useImportDiagram()
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!at) return
    const onDown = (e: MouseEvent): void => {
      const target = e.target as Node
      if (!menu.current?.contains(target) && !button.current?.contains(target)) setAt(null)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setAt(null)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [at])

  const item = 'block w-full rounded-md px-3 py-1.5 text-left text-sm hover:bg-neutral-100'
  const choose = (kind: 'files' | 'folder'): void => {
    setAt(null)
    importDiagram(kind)
  }
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={!!at}
        title={label}
        className={className}
        onClick={(e) => {
          if (at) return setAt(null)
          const rect = e.currentTarget.getBoundingClientRect()
          setAt({
            x: Math.max(8, Math.min(rect.left, window.innerWidth - 200)),
            y: rect.bottom + 2
          })
        }}
      >
        {children}
      </button>
      {at && (
        <div
          ref={menu}
          role="menu"
          style={{ left: at.x, top: at.y }}
          className="fixed z-50 w-48 rounded-lg border border-neutral-200 bg-white p-1 shadow-lg"
        >
          <button role="menuitem" className={item} onClick={() => choose('files')}>
            Excalidraw files…
          </button>
          <button role="menuitem" className={item} onClick={() => choose('folder')}>
            Folder as a project…
          </button>
        </div>
      )}
    </>
  )
}
