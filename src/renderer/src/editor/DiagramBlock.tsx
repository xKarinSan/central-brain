import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { useState } from 'react'
import { DiagramIcon } from '../components/Icons'
import { useVaultStore } from '../store/vaultStore'
import { DiagramViewer } from './DiagramViewer'
import { useDiagramPreview } from './diagramPreview'
import { useEditDiagram } from './openDiagramTab'

const dots = {
  backgroundImage: 'radial-gradient(circle, var(--cb-dots) 1px, transparent 1px)',
  backgroundSize: '12px 12px'
}

const button =
  'rounded-md border border-neutral-200 bg-white px-2 py-0.5 text-xs text-neutral-700 hover:bg-neutral-100'

/**
 * A diagram in a note: a read-only card with the diagram's picture. Click it to see the diagram
 * large; Edit (in the card or the viewer) opens the diagram in its own tab. The title comes from
 * the live tree, so a rename shows at once. A diagram in the trash or gone leaves the block in the
 * note, saying so, and nothing is deleted from either side.
 */
export function DiagramBlock({
  node,
  editor,
  selected,
  updateAttributes
}: NodeViewProps): React.JSX.Element {
  const id = node.attrs.id as string
  const preview = useDiagramPreview(id)
  const edit = useEditDiagram()
  const [viewing, setViewing] = useState(false)
  const editable = editor.isEditable

  const frame = `my-1 overflow-hidden rounded-lg border ${
    selected ? 'border-blue-400 ring-2 ring-blue-200' : 'border-neutral-200'
  }`

  if (preview.status === 'loading')
    return (
      <NodeViewWrapper className={frame} data-loading data-diagram={id}>
        <div className="h-24" contentEditable={false} />
      </NodeViewWrapper>
    )

  if (preview.status !== 'live') {
    const trashed = preview.status === 'trashed'
    const name = trashed ? preview.title : (node.attrs.title as string) || 'Diagram'
    return (
      <NodeViewWrapper className={frame} data-diagram={id}>
        <div
          contentEditable={false}
          className="flex items-center gap-3 px-4 py-3 text-sm text-neutral-600"
        >
          <DiagramIcon className="h-5 w-5 shrink-0 text-neutral-400" />
          <span className="min-w-0 flex-1 truncate">
            {name} · {trashed ? 'Diagram in trash' : 'Diagram not found'}
          </span>
          {trashed && editable && (
            <button
              className={button}
              onClick={() =>
                void window.api.vault
                  .restore(id)
                  .then(() => useVaultStore.getState().refresh())
                  .catch(() => {})
              }
            >
              Restore
            </button>
          )}
        </div>
      </NodeViewWrapper>
    )
  }

  const duplicate = (): void => {
    void window.api.vault
      .duplicate(id)
      .then(async (copyId) => {
        await useVaultStore.getState().refresh()
        const copy = useVaultStore.getState().tree?.diagrams.find((d) => d.id === copyId)
        updateAttributes({ id: copyId, title: copy?.title ?? preview.title })
      })
      .catch(() => {})
  }

  return (
    <NodeViewWrapper className={frame} data-diagram={id}>
      <div contentEditable={false}>
        <div className="flex items-center gap-2 border-b border-neutral-200 px-3 py-1.5">
          <DiagramIcon className="h-4 w-4 shrink-0 text-violet-600" />
          <span className="min-w-0 truncate text-sm font-semibold text-neutral-900">
            {preview.title || 'Untitled'}
          </span>
          {preview.project && (
            <span className="min-w-0 truncate text-xs text-neutral-500">in {preview.project}</span>
          )}
          {editable && (
            <span className="ml-auto flex shrink-0 gap-1.5">
              {preview.svg && (
                <button className={button} onClick={() => setViewing(true)}>
                  View
                </button>
              )}
              <button className={button} onClick={() => edit(id)}>
                Edit
              </button>
              <button
                className={button}
                title="Make a copy of the diagram and show the copy here"
                onClick={duplicate}
              >
                Duplicate
              </button>
            </span>
          )}
        </div>
        <div
          className={`flex items-center justify-center bg-neutral-50 text-neutral-300 ${
            editable ? 'h-64' : ''
          }`}
          style={dots}
        >
          {preview.svg ? (
            <img
              alt={preview.title}
              draggable={false}
              onClick={() => editable && setViewing(true)}
              className={`object-contain p-2 dark:invert-[0.93] dark:hue-rotate-180 ${
                editable ? 'h-full w-full cursor-zoom-in' : 'max-h-[600px] max-w-full'
              }`}
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(preview.svg)}`}
            />
          ) : (
            <DiagramIcon className="my-8 h-8 w-8" />
          )}
        </div>
      </div>
      {viewing && preview.svg && (
        <DiagramViewer
          title={preview.title}
          svg={preview.svg}
          onEdit={() => edit(id)}
          onClose={() => setViewing(false)}
        />
      )}
    </NodeViewWrapper>
  )
}
