import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { useState } from 'react'
import { assetUrl } from '../lib/assetUrl'
import { FullscreenViewer } from './FullscreenViewer'
import { formatTimestamp } from './videoUrl'
import { snapshotSource } from './videoCapture'
import { hasPlayer, seekVideo } from './videoPlayer'

/** An image block with a fullscreen button (design 02). A missing file shows a placeholder. */
export function ImageBlock({
  node,
  extension,
  selected,
  editor,
  getPos
}: NodeViewProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [broken, setBroken] = useState(false)
  const [seekable, setSeekable] = useState<string | null>(null)

  // A video snapshot sends its video back to its moment. The timestamp paragraph above it says which.
  const source = (): { id: string; start: number } | null => {
    const pos = getPos()
    return typeof pos === 'number' ? snapshotSource(editor.state.doc, pos) : null
  }
  const checkSeekable = (): void => {
    const from = source()
    setSeekable(from && hasPlayer(from.id) ? formatTimestamp(from.start) : null)
  }
  const seek = (from: HTMLElement): void => {
    const at = source()
    if (at) seekVideo(at.id, at.start, from)
  }
  const src = node.attrs.src as string
  const alt = (node.attrs.alt as string | null) ?? ''
  const url = assetUrl((extension.options as { noteId: string }).noteId, src)

  return (
    <NodeViewWrapper
      className={`group relative overflow-hidden rounded-xl bg-neutral-100 p-3 ${
        selected ? 'ring-2 ring-blue-300' : ''
      }`}
      data-image
      onPointerEnter={checkSeekable}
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
          onClick={(e) => seekable && seek(e.currentTarget)}
          title={seekable ? `Go to ${seekable} in the video` : undefined}
          className={`mx-auto block max-h-[640px] max-w-full ${seekable ? 'cursor-pointer' : ''}`}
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
