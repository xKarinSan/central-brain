import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { useEffect, useRef, useState } from 'react'
import type { LinkPreview } from '@shared/api'
import { fetchPreview } from '../lib/linkPreviewClient'
import { noteBlocks, snapshotBlocks } from './videoCapture'
import { isSandbox } from '../lib/sandbox'
import { withCleanFrame } from './cleanFrame'
import { createPlayer, registerPlayer, type Player } from './videoPlayer'
import { canSnapshot, captureElement, SNAPSHOT_UNSUPPORTED } from './videoSnapshot'
import { embedUrl, formatTimestamp, parseClock, parseYouTube } from './videoUrl'

type Pending = 'snapshot' | 'note'

/**
 * A YouTube video: the player, a Snapshot button and a Note panel. A snapshot or a note is written
 * into the page just below the video (and below the last one taken from it) as ordinary blocks, a
 * timestamp link with an image or text, so the page stays plain Markdown. When the page is
 * read-only (PDF export) it draws a poster card instead of the player.
 */
export function VideoBlock(props: NodeViewProps): React.JSX.Element {
  const { node, editor } = props
  const url = node.attrs.url as string
  const ref = parseYouTube(url)
  if (!ref) {
    return editor.isEditable ? (
      <VideoAddress {...props} />
    ) : (
      <NodeViewWrapper data-video="invalid">{url}</NodeViewWrapper>
    )
  }
  if (!editor.isEditable || navigator.onLine === false) {
    return <VideoPoster {...props} url={url} readOnly={!editor.isEditable} />
  }
  return <VideoPlayer {...props} id={ref.id} start={ref.start} url={url} />
}

function VideoPlayer({
  node,
  editor,
  extension,
  getPos,
  selected,
  id,
  start,
  url
}: NodeViewProps & { id: string; start: number; url: string }): React.JSX.Element {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const playerRef = useRef<Player | null>(null)
  const anchor = useRef<number | null>(null)
  // When the pointer last left the video. Infinity while it is over it. YouTube keeps its overlay
  // up for a few seconds after that, which a snapshot must wait out.
  const quietSince = useRef(0)
  // Tells this player's page from another's, so the app can read the picture out of the right one.
  const [frameKey] = useState(() => crypto.randomUUID().replace(/-/g, '').slice(0, 20))
  const [replaying, setReplaying] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const [text, setText] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [clock, setClock] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const noteId = (extension.options as { noteId: string }).noteId
  const snapshotsOk = canSnapshot()

  useEffect(() => {
    const iframe = frameRef.current
    if (!iframe) return
    const player = createPlayer(iframe)
    playerRef.current = player
    const unregister = registerPlayer(id, { player, el: iframe })
    return () => {
      unregister()
      player.destroy()
      playerRef.current = null
    }
  }, [id])

  // Keeps the place for the next capture in step with edits above it.
  useEffect(() => {
    const follow = ({
      transaction
    }: {
      transaction: { mapping: { map: (n: number, a?: number) => number } }
    }): void => {
      if (anchor.current !== null) anchor.current = transaction.mapping.map(anchor.current, -1)
    }
    editor.on('transaction', follow)
    return () => {
      editor.off('transaction', follow)
    }
  }, [editor])

  /** Writes blocks below the video, or below the last capture, in one step (one undo). */
  const insert = (blocks: ReturnType<typeof noteBlocks>): void => {
    const pos = getPos()
    if (typeof pos !== 'number') return
    const doc = editor.state.doc
    const end = pos + node.nodeSize
    let at = anchor.current !== null && anchor.current >= end ? anchor.current : end
    at = Math.min(at, doc.content.size)
    if (doc.resolve(at).depth !== 0) at = end
    const content = at >= doc.content.size ? [...blocks, { type: 'paragraph' }] : blocks
    const before = doc.content.size
    editor.chain().insertContentAt(at, content).run()
    anchor.current =
      at + (editor.state.doc.content.size - before) - (content.length > blocks.length ? 2 : 0)
  }

  /**
   * Saves the picture of the video. On the desktop the picture is read out of the player's own page,
   * so it is the video's frame at its own size with none of YouTube's controls over it, and it is
   * instant, paused or playing; the time is the one of that frame. Where that is not possible (the
   * web version, or a video that has shown nothing yet) the window is captured instead, which
   * would include YouTube's overlay, so the video is first replayed until the overlay has gone.
   * `typedSeconds` is a time the person typed because the player reported none.
   */
  const takeSnapshot = async (typedSeconds?: number): Promise<void> => {
    const iframe = frameRef.current
    const player = playerRef.current
    if (!iframe) return
    setBusy(true)
    setMessage('')
    try {
      let bytes: Uint8Array | null = null
      let seconds = typedSeconds ?? 0
      if (!isSandbox) {
        const frame = await window.api.video.frame(frameKey).catch(() => null)
        if (frame) {
          bytes = frame.png
          seconds = frame.seconds
        }
      }
      if (!bytes) {
        if (typedSeconds !== undefined || !player || player.getTime() === null) {
          if (typedSeconds === undefined) {
            setPending('snapshot') // no time to go by: ask for one
            setClock('')
            return
          }
          bytes = await captureElement(iframe)
        } else {
          setReplaying(true)
          const frame = await withCleanFrame(player, quietSince.current, () =>
            captureElement(iframe)
          )
          bytes = frame.value
          seconds = frame.seconds
        }
      }
      const src = await window.api.note.addImage(
        noteId,
        bytes,
        `snapshot-${formatTimestamp(seconds).replace(/:/g, '-')}.png`
      )
      insert(snapshotBlocks(id, seconds, src))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The snapshot could not be taken.')
    } finally {
      setReplaying(false)
      setBusy(false)
    }
  }

  const writeNote = (seconds: number): void => {
    if (!text.trim()) return
    insert(noteBlocks(id, seconds, text))
    setText('')
  }

  const run = (kind: Pending, seconds: number): void => {
    setPending(null)
    if (kind === 'snapshot') void takeSnapshot(seconds)
    else writeNote(seconds)
  }

  const request = (kind: Pending): void => {
    if (kind === 'snapshot') {
      void takeSnapshot()
      return
    }
    if (!text.trim()) return
    const time = playerRef.current?.getTime() ?? null
    if (time === null) {
      setPending(kind) // the player has not reported a time: ask for one
      setClock('')
      return
    }
    run(kind, time)
  }

  const button =
    'rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-sm text-neutral-800 hover:bg-neutral-50 disabled:opacity-50'

  return (
    <NodeViewWrapper
      className={`rounded-xl bg-neutral-100 p-3 ${selected ? 'ring-2 ring-blue-300' : ''}`}
      data-video="player"
    >
      <div
        className="aspect-video w-full overflow-hidden rounded-lg bg-black"
        contentEditable={false}
        onPointerEnter={() => (quietSince.current = Infinity)}
        onPointerLeave={() => (quietSince.current = Date.now())}
      >
        <iframe
          ref={frameRef}
          src={embedUrl(id, start, frameKey)}
          title="Video player"
          className="h-full w-full border-0"
          allow="accelerometer; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2" contentEditable={false}>
        <button
          type="button"
          className={button}
          disabled={busy || !snapshotsOk}
          title={snapshotsOk ? 'Save the current frame as an image' : SNAPSHOT_UNSUPPORTED}
          onClick={() => request('snapshot')}
        >
          {busy ? 'Capturing…' : 'Snapshot'}
        </button>
        <button
          type="button"
          className={button}
          aria-expanded={noteOpen}
          onClick={() => setNoteOpen((open) => !open)}
        >
          Note
        </button>
        <a
          href={url}
          onClick={(e) => {
            e.preventDefault()
            window.open(url, '_blank', 'noopener')
          }}
          className="ml-auto text-xs text-neutral-500 underline underline-offset-2"
        >
          Open on YouTube
        </a>
      </div>
      {replaying && (
        <p className="mt-1 text-xs text-neutral-500">
          Getting a frame without YouTube&apos;s overlay. If the video is paused it replays muted
          for a few seconds.
        </p>
      )}
      {!snapshotsOk && <p className="mt-1 text-xs text-neutral-500">{SNAPSHOT_UNSUPPORTED}</p>}
      {message && (
        <p role="alert" className="mt-1 text-sm text-red-600">
          {message}
        </p>
      )}
      {pending && (
        <form
          className="mt-2 flex items-center gap-2 text-sm"
          contentEditable={false}
          onSubmit={(e) => {
            e.preventDefault()
            const seconds = parseClock(clock)
            if (seconds === null) setMessage('Enter a time like 12:34.')
            else {
              setMessage('')
              run(pending, seconds)
            }
          }}
        >
          <span className="text-neutral-600">The player did not report its time. Time:</span>
          <input
            autoFocus
            value={clock}
            onChange={(e) => setClock(e.target.value)}
            placeholder="12:34"
            className="w-24 rounded-md border border-neutral-300 px-2 py-1"
          />
          <button type="submit" className={button}>
            Continue
          </button>
          <button type="button" className={button} onClick={() => setPending(null)}>
            Cancel
          </button>
        </form>
      )}
      {noteOpen && (
        <div className="mt-2 flex flex-col gap-2" contentEditable={false}>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            placeholder="A note for this moment"
            aria-label="Note for this moment"
            className="w-full resize-y rounded-md border border-neutral-300 bg-white p-2 text-sm"
          />
          <div className="flex gap-2">
            <button type="button" className={button} onClick={() => setText('')}>
              Clear
            </button>
            <button
              type="button"
              className={button}
              disabled={!text.trim()}
              onClick={() => request('note')}
            >
              Write
            </button>
          </div>
        </div>
      )}
    </NodeViewWrapper>
  )
}

/** One preview per video, whatever start time the address carries. */
function posterKey(url: string): string {
  const ref = parseYouTube(url)
  return ref ? `https://www.youtube.com/watch?v=${ref.id}` : url
}

/** The video without a player: its thumbnail and title, for the PDF export and when offline. */
function VideoPoster({
  url,
  selected,
  readOnly
}: NodeViewProps & { url: string; readOnly: boolean }): React.JSX.Element {
  const [loaded, setLoaded] = useState<{ url: string; preview: LinkPreview | null } | null>(null)
  useEffect(() => {
    let live = true
    void fetchPreview(posterKey(url)).then((preview) => live && setLoaded({ url, preview }))
    return () => {
      live = false
    }
  }, [url])
  const preview = loaded?.url === url ? loaded.preview : null
  const loading = loaded?.url === url ? undefined : ''

  return (
    <NodeViewWrapper
      className={`rounded-xl ${selected ? 'ring-2 ring-blue-300' : ''}`}
      data-video="poster"
      data-loading={loading}
    >
      <a
        href={url}
        onClick={(e) => {
          e.preventDefault()
          window.open(url, '_blank', 'noopener')
        }}
        className="flex overflow-hidden rounded-xl border border-neutral-200 bg-white no-underline"
      >
        {preview?.image && (
          <span className="relative block h-[104px] w-[185px] shrink-0 bg-neutral-100">
            <img
              src={preview.image}
              alt=""
              draggable={false}
              className="h-full w-full object-cover"
            />
            <span className="absolute inset-0 flex items-center justify-center text-white">
              <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
                <circle cx="14" cy="14" r="14" className="fill-neutral-900" />
                <path d="M11 8.5v11l9-5.5z" fill="currentColor" />
              </svg>
            </span>
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-5 py-4">
          <span className="truncate text-[15px] font-medium text-neutral-900">
            {preview?.title || 'YouTube video'}
          </span>
          <span className="break-all text-xs text-neutral-500">{url}</span>
          {!readOnly && (
            <span className="text-xs text-neutral-500">Offline: open it in the browser.</span>
          )}
        </span>
      </a>
    </NodeViewWrapper>
  )
}

/** A new video block asks for the address. Anything but a YouTube address is refused. */
function VideoAddress({
  editor,
  getPos,
  node,
  updateAttributes
}: NodeViewProps): React.JSX.Element {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  return (
    <NodeViewWrapper className="rounded-xl bg-neutral-100 p-3" data-video="address">
      <form
        className="flex flex-wrap items-center gap-2 text-sm"
        contentEditable={false}
        onSubmit={(e) => {
          e.preventDefault()
          const text = value.trim()
          if (!parseYouTube(text)) setError('Enter a YouTube address.')
          else updateAttributes({ url: text })
        }}
      >
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Paste a YouTube link"
          aria-label="YouTube link"
          className="min-w-0 flex-1 rounded-md border border-neutral-300 bg-white px-2 py-1.5"
        />
        <button
          type="submit"
          className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 hover:bg-neutral-50"
        >
          Embed
        </button>
        <button
          type="button"
          className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 hover:bg-neutral-50"
          onClick={() => {
            const pos = getPos()
            if (typeof pos === 'number')
              editor
                .chain()
                .deleteRange({ from: pos, to: pos + node.nodeSize })
                .run()
          }}
        >
          Cancel
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-1 text-sm text-red-600">
          {error}
        </p>
      )}
    </NodeViewWrapper>
  )
}
