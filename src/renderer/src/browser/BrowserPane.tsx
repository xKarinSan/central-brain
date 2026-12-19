import { useCallback, useEffect, useRef, useState } from 'react'
import { useTabActions } from '../hooks/useTabs'
import { captureSelection, copyClip, errorText, writeClipToNewPage } from '../clip/clipActions'
import type { BrowserHandoff } from '@shared/api'
import { useBrowserStore } from '../store/browserStore'
import { normalizeAddress } from './address'
import { PickLayer } from './PickLayer'
import { BROWSER_PARTITION, type WebviewElement } from './webview'
import { CloseIcon, GlobeIcon } from '../components/Icons'

const ICON = 'h-4 w-4'
const navButton =
  'rounded-md p-1.5 text-neutral-600 hover:bg-neutral-200 disabled:opacity-40 disabled:hover:bg-transparent'

interface Notice {
  kind: 'info' | 'error'
  text: string
}

/**
 * One browser tab (plan 10): a toolbar and the web page in a `<webview>`. The pane stays mounted
 * while another tab is shown (BrowserHost hides it), so the page keeps its scroll position, form
 * input and history. The web page runs in the app's `cb-browser` session, which lives in memory
 * only, so no history, cookies or logins outlive the app.
 */
export function BrowserPane({ id, active }: { id: string; active: boolean }): React.JSX.Element {
  const tab = useBrowserStore((s) => s.tabs[id])
  const patch = useBrowserStore((s) => s.patch)
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<WebviewElement | null>(null)
  const readyRef = useRef(false)
  const { openInNewTab } = useTabActions()
  const [address, setAddress] = useState('')
  const [editing, setEditing] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [handoff, setHandoff] = useState<BrowserHandoff | null>(null)
  const addressRef = useRef<HTMLInputElement>(null)

  // The page itself. Made by hand (not in JSX) so React never re-sets its address attribute.
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    useBrowserStore.getState().ensure(id)
    const view = document.createElement('webview') as WebviewElement
    view.setAttribute('partition', BROWSER_PARTITION)
    view.setAttribute('src', useBrowserStore.getState().tabs[id]?.url || 'about:blank')
    view.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;'
    viewRef.current = view
    readyRef.current = false

    const sync = (): void => {
      if (!readyRef.current) return
      const url = view.getURL()
      patch(id, {
        url: url === 'about:blank' ? '' : url,
        canGoBack: view.canGoBack(),
        canGoForward: view.canGoForward()
      })
    }
    const on = (name: string, handler: (e: Event) => void): void =>
      view.addEventListener(name, handler)
    on('dom-ready', () => {
      readyRef.current = true
      patch(id, { guestId: view.getWebContentsId() })
      sync()
    })
    on('did-start-loading', () => patch(id, { loading: true, error: '' }))
    on('did-stop-loading', () => {
      patch(id, { loading: false })
      sync()
    })
    on('did-navigate', sync)
    on('did-navigate-in-page', sync)
    on('page-title-updated', (e) => patch(id, { title: (e as Event & { title: string }).title }))
    on('did-fail-load', (e) => {
      const f = e as Event & { errorCode: number; errorDescription: string; isMainFrame: boolean }
      if (f.isMainFrame && f.errorCode !== -3)
        patch(id, { error: `This page could not be loaded (${f.errorDescription}).` })
    })
    host.appendChild(view)
    return () => {
      viewRef.current = null
      readyRef.current = false
      view.remove()
    }
  }, [id, patch])

  // A hidden tab keeps playing otherwise.
  useEffect(() => {
    if (readyRef.current) viewRef.current?.setAudioMuted(!active)
  }, [active, tab?.guestId])

  useEffect(() => {
    if (active && tab && !tab.url) addressRef.current?.focus()
  }, [active, tab])

  useEffect(() => {
    if (!notice || notice.kind === 'error') return
    const timer = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  const go = (input: string): void => {
    const url = normalizeAddress(input)
    if (!url) {
      setNotice({ kind: 'error', text: 'Enter a web address, such as example.com.' })
      return
    }
    setNotice(null)
    patch(id, { url, error: '' })
    const view = viewRef.current
    if (view && readyRef.current) void view.loadURL(url).catch(() => {})
    else view?.setAttribute('src', url)
  }

  const capture = useCallback(
    async (mode: 'copy' | 'page') => {
      const guestId = useBrowserStore.getState().tabs[id]?.guestId
      if (guestId == null) return
      setBusy(true)
      try {
        const result = await captureSelection(guestId)
        if (mode === 'copy') {
          await copyClip(result)
          setNotice({ kind: 'info', text: 'Copied. Paste it into a note with Ctrl+V.' })
        } else {
          const noteId = await writeClipToNewPage()
          openInNewTab(`/note/${noteId}`)
        }
      } catch (error) {
        setNotice({ kind: 'error', text: errorText(error, 'Nothing could be copied.') })
      } finally {
        setBusy(false)
      }
    },
    [id, openInNewTab]
  )

  const startHandoff = async (): Promise<void> => {
    const guestId = useBrowserStore.getState().tabs[id]?.guestId
    if (guestId == null) return
    setNotice(null)
    try {
      const started = await window.api.browser.handoffStart(guestId)
      setHandoff(started)
      // The extension fills the code in from the clipboard, so there is nothing to type.
      void navigator.clipboard.writeText(started.pairing).catch(() => {})
    } catch (error) {
      setNotice({ kind: 'error', text: errorText(error, 'Could not start signing in.') })
    }
  }

  const cancelHandoff = (): void => {
    setHandoff(null)
    void window.api.browser.handoffCancel()
  }

  // The extension sent the login (or the code ran out): drop the prompt and reload the page.
  useEffect(() => {
    if (!handoff) return
    return window.api.browser.onHandoffDone((done) => {
      if (done.guestId !== useBrowserStore.getState().tabs[id]?.guestId) return
      setHandoff(null)
      if (done.error) {
        setNotice({ kind: 'error', text: done.error })
        return
      }
      if (readyRef.current) viewRef.current?.reload()
      setNotice({ kind: 'info', text: `Signed in with ${done.count} cookies from Chrome.` })
    })
  }, [handoff, id])

  const view = (): WebviewElement | null => (readyRef.current ? viewRef.current : null)
  const url = tab?.url ?? ''
  const shown = editing ? address : url

  return (
    <div
      aria-hidden={!active}
      style={{ visibility: active ? 'visible' : 'hidden' }}
      className={`absolute inset-0 z-10 flex flex-col bg-white ${active ? '' : 'pointer-events-none'}`}
    >
      <form
        className="flex shrink-0 items-center gap-1 border-b border-neutral-200 bg-neutral-50 px-2 py-1.5"
        onSubmit={(e) => {
          e.preventDefault()
          go(address)
          setEditing(false)
          addressRef.current?.blur()
        }}
      >
        <button
          type="button"
          aria-label="Back"
          title="Back"
          disabled={!tab?.canGoBack}
          onClick={() => view()?.goBack()}
          className={navButton}
        >
          <span aria-hidden>←</span>
        </button>
        <button
          type="button"
          aria-label="Forward"
          title="Forward"
          disabled={!tab?.canGoForward}
          onClick={() => view()?.goForward()}
          className={navButton}
        >
          <span aria-hidden>→</span>
        </button>
        <button
          type="button"
          aria-label={tab?.loading ? 'Stop' : 'Reload'}
          title={tab?.loading ? 'Stop' : 'Reload'}
          disabled={!url}
          onClick={() => (tab?.loading ? view()?.stop() : view()?.reload())}
          className={navButton}
        >
          {tab?.loading ? <CloseIcon className={ICON} /> : <span aria-hidden>↻</span>}
        </button>
        <input
          ref={addressRef}
          value={shown}
          onFocus={(e) => {
            setAddress(url)
            setEditing(true)
            e.currentTarget.select()
          }}
          onBlur={() => setEditing(false)}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Enter a web address"
          aria-label="Web address"
          spellCheck={false}
          className="min-w-0 flex-1 rounded-md border border-neutral-300 bg-white px-3 py-1 text-sm text-neutral-900 outline-none focus:border-indigo-500"
        />
        <button
          type="button"
          aria-pressed={selecting}
          disabled={!url || tab?.guestId == null}
          onClick={() => setSelecting((s) => !s)}
          title="Pick elements on the page to copy, like inspect element"
          className={`rounded-md px-2.5 py-1 text-sm disabled:opacity-40 ${
            selecting ? 'bg-indigo-600 text-white' : 'text-neutral-700 hover:bg-neutral-200'
          }`}
        >
          Select
        </button>
        <button
          type="button"
          disabled={!url || tab?.guestId == null || handoff !== null}
          onClick={() => void startHandoff()}
          title="Google blocks sign-in here. Sign in in Chrome and pass the login to this tab"
          className="rounded-md px-2.5 py-1 text-sm text-neutral-700 hover:bg-neutral-200 disabled:opacity-40"
        >
          Sign in via Chrome
        </button>
        <button
          type="button"
          disabled={!url}
          onClick={() => window.open(url, '_blank', 'noopener')}
          title="Open this page in your own browser"
          className="rounded-md px-2.5 py-1 text-sm text-neutral-700 hover:bg-neutral-200 disabled:opacity-40"
        >
          Open in browser
        </button>
      </form>
      {handoff && (
        <div
          role="status"
          className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-indigo-200 bg-indigo-50 px-4 py-3 text-indigo-900"
        >
          <div className="min-w-0 text-sm">
            <p className="font-medium">Sign in to {handoff.host} in Chrome</p>
            <p>Then open the Central Brain extension and press Send. This code is copied.</p>
          </div>
          <code
            aria-label="Code for the extension"
            className="select-all rounded-md border border-indigo-300 bg-white px-3 py-1.5 font-mono text-xl font-bold tracking-widest text-indigo-700"
          >
            {handoff.pairing}
          </code>
          <button
            type="button"
            onClick={() => void navigator.clipboard.writeText(handoff.pairing).catch(() => {})}
            className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm text-white hover:bg-indigo-700"
          >
            Copy code
          </button>
          <button
            type="button"
            onClick={cancelHandoff}
            className="rounded-md px-3 py-1.5 text-sm hover:bg-indigo-100"
          >
            Cancel
          </button>
        </div>
      )}
      {notice && (
        <div
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`shrink-0 px-3 py-1.5 text-sm ${
            notice.kind === 'error' ? 'bg-red-50 text-red-800' : 'bg-indigo-50 text-indigo-900'
          }`}
        >
          {notice.text}
        </div>
      )}
      <div ref={hostRef} style={{ background: '#fff' }} className="relative min-h-0 flex-1">
        {!url && !tab?.error && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-neutral-500">
            <GlobeIcon className="h-8 w-8" />
            <p className="text-sm">Enter a web address above. Nothing you browse here is saved.</p>
          </div>
        )}
        {tab?.error && (
          <div className="absolute inset-x-0 top-0 z-10 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {tab.error}
          </div>
        )}
        {active && selecting && tab?.guestId != null && (
          <PickLayer
            guestId={tab.guestId}
            busy={busy}
            onCopy={() => void capture('copy')}
            onWrite={() => void capture('page')}
            onExit={() => setSelecting(false)}
          />
        )}
      </div>
    </div>
  )
}
