import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { useEffect, useState } from 'react'
import type { LinkPreview } from '@shared/api'
import { displayHost, fetchPreview } from '../lib/linkPreviewClient'

/**
 * A link preview card (design 02): title, description, host and image. While the preview loads, and
 * whenever there is none (offline, or the page has no Open Graph data), it is a plain link, so a
 * note never shows an empty or broken card. Clicking opens the page in the system browser.
 */
export function LinkPreviewCard({ node, selected }: NodeViewProps): React.JSX.Element {
  const url = node.attrs.url as string
  // Tagged with the url it was fetched for, so a changed url never shows the old card.
  const [loaded, setLoaded] = useState<{ url: string; preview: LinkPreview | null } | null>(null)

  useEffect(() => {
    let live = true
    void fetchPreview(url).then((preview) => live && setLoaded({ url, preview }))
    return () => {
      live = false
    }
  }, [url])

  const preview = loaded?.url === url ? loaded.preview : null
  const open = (e: React.MouseEvent): void => {
    e.preventDefault()
    window.open(url, '_blank', 'noopener')
  }
  const ring = selected ? 'ring-2 ring-blue-300' : ''
  // Lets the PDF export wait until the card has settled into a card or a plain link.
  const loading = loaded?.url === url ? undefined : ''

  if (!preview) {
    return (
      <NodeViewWrapper
        className={`my-1 rounded-md ${ring}`}
        data-link-preview="plain"
        data-loading={loading}
      >
        <a
          href={url}
          onClick={open}
          className="break-all underline decoration-neutral-300 underline-offset-4"
        >
          {url}
        </a>
      </NodeViewWrapper>
    )
  }

  return (
    <NodeViewWrapper
      className={`my-3 rounded-xl ${ring}`}
      data-link-preview="card"
      data-loading={loading}
    >
      <a
        href={url}
        onClick={open}
        className="flex overflow-hidden rounded-xl border border-neutral-200 bg-white no-underline hover:bg-neutral-50"
      >
        <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-4 py-3.5">
          <span className="truncate text-[15px] font-medium text-neutral-900">
            {preview.title || displayHost(url)}
          </span>
          {preview.description && (
            <span className="line-clamp-2 text-sm leading-snug text-neutral-600">
              {preview.description}
            </span>
          )}
          <span className="mt-1.5 text-xs text-neutral-500">{preview.host}</span>
        </span>
        {preview.image && (
          <img
            src={preview.image}
            alt=""
            draggable={false}
            className="h-[104px] w-[200px] shrink-0 bg-neutral-100 object-cover"
          />
        )}
      </a>
    </NodeViewWrapper>
  )
}
