import { FullscreenViewer } from './FullscreenViewer'

/**
 * A diagram shown large and read-only, like an image: drag to pan, scroll to zoom. The only way on
 * from here is Edit, which opens the diagram in its own tab.
 */
export function DiagramViewer({
  title,
  svg,
  onEdit,
  onClose
}: {
  title: string
  svg: string
  onEdit: () => void
  onClose: () => void
}): React.JSX.Element {
  return (
    <FullscreenViewer
      title={title || 'Diagram'}
      onClose={onClose}
      actions={
        <button
          onClick={() => {
            onClose()
            onEdit()
          }}
          className="rounded-md bg-(--color-viewer-chip) px-3 py-1 text-sm text-(--color-viewer-ink) hover:bg-(--color-viewer-chip-hover)"
        >
          Edit
        </button>
      }
    >
      <img
        alt={title}
        draggable={false}
        className="max-h-[80vh] max-w-[80vw] rounded-md bg-white"
        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
      />
    </FullscreenViewer>
  )
}
