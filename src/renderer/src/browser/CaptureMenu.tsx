/** The menu a right-click on the selection (or on a pasted clip) opens: Copy, Write into new page. */
export function CaptureMenu({
  x,
  y,
  heading,
  busy,
  onCopy,
  onWrite,
  onClose
}: {
  x: number
  y: number
  heading?: string
  busy: boolean
  onCopy: () => void
  onWrite: () => void
  onClose: () => void
}): React.JSX.Element {
  const item =
    'block w-full rounded px-3 py-1.5 text-left text-sm text-neutral-800 hover:bg-neutral-100 disabled:opacity-50'
  return (
    <>
      <div
        className="fixed inset-0 z-40"
        onMouseDown={(e) => {
          e.stopPropagation()
          onClose()
        }}
        onContextMenu={(e) => e.preventDefault()}
      />
      <div
        role="menu"
        style={{ left: x, top: y }}
        className="absolute z-50 min-w-48 rounded-md border border-neutral-200 bg-white p-1 shadow-lg"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {heading && <div className="px-3 py-1 text-xs text-neutral-500">{heading}</div>}
        <button
          type="button"
          role="menuitem"
          disabled={busy}
          onClick={() => {
            onClose()
            onCopy()
          }}
          className={item}
        >
          Copy
        </button>
        <button
          type="button"
          role="menuitem"
          disabled={busy}
          onClick={() => {
            onClose()
            onWrite()
          }}
          className={item}
        >
          Write into new page
        </button>
      </div>
    </>
  )
}
