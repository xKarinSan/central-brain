import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { copyClip, errorText, writeClipToNewPage } from '../clip/clipActions'
import { clipToContent } from '../clip/clipToMarkdown'
import { isImageFile } from '../editor/imageUpload'
import { useTabActions } from '../hooks/useTabs'
import { useBrowserStore } from '../store/browserStore'
import { normalizeAddress } from './address'
import { CaptureMenu } from './CaptureMenu'
import { GlobeIcon } from '../components/Icons'

const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg'
}

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Bytes and extension of a `data:image/...;base64,` address, or null. */
function decodeDataImage(src: string): { bytes: Uint8Array; ext: string } | null {
  const m = /^data:(image\/[\w.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(src)
  const ext = m ? MIME_EXT[m[1].toLowerCase()] : undefined
  if (!m || !ext) return null
  const binary = atob(m[2].replace(/\s/g, ''))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return { bytes, ext }
}

/**
 * The browser tab of the web version (plan 10). A web page cannot show or read other sites, so
 * nothing is browsed here: the site is opened in the visitor's own browser, and what they copy there
 * is pasted into this pad. The paste is turned into note content the same way a capture in the
 * desktop app is, with the same Copy and Write into new page actions. Remote images cannot be
 * fetched from a page, so they become links; pictures that came with the paste are kept.
 */
export function CapturePad(): React.JSX.Element {
  const { id = '' } = useParams()
  const pad = useBrowserStore((s) => s.tabs[id]?.pad ?? null)
  const patch = useBrowserStore((s) => s.patch)
  const { openInNewTab } = useTabActions()
  const [address, setAddress] = useState('')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    useBrowserStore.getState().ensure(id)
  }, [id])

  const sourceUrl = normalizeAddress(address) ?? ''
  const sourceTitle = title.trim() || (sourceUrl ? new URL(sourceUrl).hostname : 'Web clip')

  const take = useCallback(
    async (data: DataTransfer): Promise<void> => {
      const html = data.getData('text/html')
      const text = data.getData('text/plain')
      const files = Array.from(data.files).filter(isImageFile)
      if (!html && !text && files.length === 0) return
      setBusy(true)
      try {
        await window.api.clip.begin()
        const paths = new Map<string, string | null>()
        const urls = new Map<string, string>()
        let content = html

        if (html) {
          const doc = new DOMParser().parseFromString(html, 'text/html')
          for (const img of Array.from(doc.images)) {
            const src = img.getAttribute('src') ?? ''
            if (paths.has(src)) continue
            const data64 = decodeDataImage(src)
            if (data64) {
              paths.set(
                src,
                await window.api.clip
                  .addImage(data64.bytes, `image.${data64.ext}`)
                  .catch(() => null)
              )
            } else {
              paths.set(src, null)
              if (/^https?:\/\//i.test(src)) urls.set(src, src)
            }
          }
        } else {
          content = text
            .split(/\n{2,}/)
            .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
            .join('')
        }

        for (const [i, file] of files.entries()) {
          const ext = MIME_EXT[file.type] ?? 'png'
          const key = `file:${i}`
          const bytes = new Uint8Array(await file.arrayBuffer())
          paths.set(key, await window.api.clip.addImage(bytes, `image.${ext}`).catch(() => null))
          content += `<p><img src="${key}" alt="${escapeHtml(file.name.replace(/\.[^.]+$/, ''))}"></p>`
        }

        const made = clipToContent(content, { title: sourceTitle, url: sourceUrl }, { paths, urls })
        const clip = await window.api.clip.save({
          markdown: made.markdown,
          title: sourceTitle,
          sourceUrl
        })
        patch(id, { pad: { clip, html: made.html } })
        setNotice(null)
      } catch (error) {
        setNotice({ kind: 'error', text: errorText(error, 'That could not be captured.') })
      } finally {
        setBusy(false)
      }
    },
    [id, patch, sourceTitle, sourceUrl]
  )

  // Paste anywhere on the page (except in the address and title fields) goes to the pad.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent): void => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      if (!e.clipboardData) return
      e.preventDefault()
      void take(e.clipboardData)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [take])

  const copy = async (): Promise<void> => {
    if (!pad) return
    try {
      await copyClip(pad)
      setNotice({ kind: 'info', text: 'Copied. Paste it into a note with Ctrl+V.' })
    } catch (error) {
      setNotice({ kind: 'error', text: errorText(error, 'Nothing could be copied.') })
    }
  }

  const write = async (): Promise<void> => {
    setBusy(true)
    try {
      openInNewTab(`/note/${await writeClipToNewPage()}`)
    } catch (error) {
      setNotice({ kind: 'error', text: errorText(error, 'The page could not be made.') })
    } finally {
      setBusy(false)
    }
  }

  const field =
    'min-w-0 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 outline-none focus:border-indigo-500'
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 px-6 py-8">
      <header className="flex items-center gap-2 text-neutral-900">
        <GlobeIcon className="h-5 w-5 text-neutral-500" />
        <h1 className="text-xl font-semibold">Capture from a website</h1>
      </header>
      <p className="text-sm text-neutral-600">
        A web page cannot show other sites, so this version works with your own browser: open the
        site, select the part you want, copy it, then paste it here. Pictures that come with the
        paste are kept; pictures that are only links stay links. The desktop app has a built-in
        browser that selects and captures for you.
      </p>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (sourceUrl) window.open(sourceUrl, '_blank', 'noopener,noreferrer')
          else setNotice({ kind: 'error', text: 'Enter a web address, such as example.com.' })
        }}
      >
        <input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Web address (optional)"
          aria-label="Web address"
          spellCheck={false}
          className={`${field} flex-1`}
        />
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title (optional)"
          aria-label="Title"
          className={`${field} w-56`}
        />
        <button
          type="submit"
          className="rounded-md px-3 py-1.5 text-sm text-neutral-700 ring-1 ring-neutral-300 hover:bg-neutral-100"
        >
          Open site
        </button>
      </form>

      <div
        tabIndex={0}
        onContextMenu={(e) => {
          if (!pad) return
          e.preventDefault()
          const r = e.currentTarget.getBoundingClientRect()
          setMenu({ x: e.clientX - r.left, y: e.clientY - r.top })
        }}
        className="relative min-h-48 rounded-lg border-2 border-dashed border-neutral-300 p-4 outline-none focus:border-indigo-500"
      >
        {pad ? (
          <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap break-words text-sm text-neutral-800">
            {pad.clip.markdown}
          </pre>
        ) : (
          <p className="py-12 text-center text-sm text-neutral-500">
            {busy ? 'Reading what you pasted…' : 'Click here, then paste (Ctrl+V) what you copied.'}
          </p>
        )}
        {menu && (
          <CaptureMenu
            x={menu.x}
            y={menu.y}
            busy={busy}
            onCopy={() => void copy()}
            onWrite={() => void write()}
            onClose={() => setMenu(null)}
          />
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!pad || busy}
          onClick={() => void copy()}
          className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm text-white disabled:opacity-40"
        >
          Copy
        </button>
        <button
          type="button"
          disabled={!pad || busy}
          onClick={() => void write()}
          className="rounded-md px-3 py-1.5 text-sm text-neutral-700 ring-1 ring-neutral-300 hover:bg-neutral-100 disabled:opacity-40"
        >
          Write into new page
        </button>
        {notice && (
          <span
            role={notice.kind === 'error' ? 'alert' : 'status'}
            className={`text-sm ${notice.kind === 'error' ? 'text-red-700' : 'text-indigo-800'}`}
          >
            {notice.text}
          </span>
        )}
      </div>
    </div>
  )
}
