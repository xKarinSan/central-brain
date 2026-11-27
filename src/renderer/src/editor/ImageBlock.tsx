import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { useState } from 'react'
import { assetUrl } from '../lib/assetUrl'
import { FullscreenViewer } from './FullscreenViewer'

/** An image block with a fullscreen button (design 02). A missing file shows a placeholder. */
export function ImageBlock({ node, extension, selected }: NodeViewProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [broken, setBroken] = useState(false)
  const src = node.attrs.src as string
  const alt = (node.attrs.alt as string | null) ?? ''
  const url = assetUrl((extension.options as { noteId: string }).noteId, src)

  return (
    <NodeViewWrapper
      className={`group relative my-3 overflow-hidden rounded-xl bg-neutral-100 ${
        selected ? 'ring-2 ring-blue-300' : ''
      }`}
      data-image
    >
      {broken ? (
        <div className="flex h-40 items-center justify-center text-sm text-neutral-500">
          [Image not found: {src}]
        </div>
      ) : (
        <img
          src={url}
          alt={alt}
          draggable={false}
          onError={() => setBroken(true)}
          className="mx-auto block max-h-[640px] max-w-full"
        />
      )}
      {!broken && (
        <button
          type="button"
          contentEditable={false}
          aria-label="View fullscreen"
          title="View fullscreen"
          onClick={() => setOpen(true)}
          className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-md bg-neutral-800 text-white opacity-90 hover:opacity-100"
        >
          ⛶
        </button>
      )}
      {open && (
        <FullscreenViewer title="Image" onClose={() => setOpen(false)}>
          <img
            src={url}
            alt={alt}
            draggable={false}
            style={{ maxWidth: '90vw', maxHeight: '88vh' }}
          />
        </FullscreenViewer>
      )}
    </NodeViewWrapper>
  )
}
