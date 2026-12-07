import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { activeTab, tabAt, tabShortcut, useTabsStore } from '../store/tabsStore'
import { isPrintPath } from '../store/layoutStore'

/** The id of the scrolling page area (`<main>` in AppShell), whose position each tab remembers. */
export const SCROLL_ID = 'page-scroll'

/** Scroll positions of the tabs, by tab and route, for this session only. */
const scrollTops = new Map<string, number>()

function scrollKey(): string {
  const tab = activeTab(useTabsStore.getState())
  return `${tab.id}|${tab.path}`
}

function rememberScroll(): void {
  const el = document.getElementById(SCROLL_ID)
  if (el) scrollTops.set(scrollKey(), el.scrollTop)
}

/**
 * Scrolls the page area to where the (now active) tab was. The new page may not have rendered yet,
 * so it retries for about a second until the position holds.
 */
function restoreScroll(): void {
  const top = scrollTops.get(scrollKey()) ?? 0
  const start = performance.now()
  const step = (): void => {
    const el = document.getElementById(SCROLL_ID)
    if (!el) return
    el.scrollTop = top
    if (Math.abs(el.scrollTop - top) < 2 || performance.now() - start > 1000) return
    requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

export interface TabActions {
  /** Shows the tab. */
  activate: (id: string) => void
  /** Closes the tab; when it was the open one, shows the neighbour that takes over. */
  close: (id: string) => void
  /** Opens a route in a new tab right of the current one and shows it. */
  openInNewTab: (path: string, state?: unknown) => void
}

/**
 * Tab actions. The store never navigates: the route is what the page shows, so each action
 * updates the tabs and then moves the route to the active tab's.
 */
export function useTabActions(): TabActions {
  const navigate = useNavigate()
  return useMemo(() => {
    const showActive = (): void => {
      navigate(activeTab(useTabsStore.getState()).path)
      restoreScroll()
    }
    return {
      activate: (id) => {
        if (useTabsStore.getState().activeId === id) return
        rememberScroll()
        useTabsStore.getState().activate(id)
        showActive()
      },
      close: (id) => {
        const wasActive = useTabsStore.getState().activeId === id
        if (wasActive) rememberScroll()
        useTabsStore.getState().close(id)
        if (wasActive) showActive()
      },
      openInNewTab: (path, state) => {
        rememberScroll()
        useTabsStore.getState().open(path)
        navigate(path, state === undefined ? undefined : { state })
        restoreScroll()
      }
    }
  }, [navigate])
}

/**
 * Keeps the tabs and the route in step. The route is the source of truth: whatever the app
 * navigates to becomes what the active tab shows. Restores the saved tabs once, on the first
 * render after the app opens.
 */
export function useTabSync(vaultPath: string): void {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const restored = useRef(false)
  /** The route the restore moved to, until the router arrives there. */
  const expected = useRef<string | null>(null)

  useEffect(() => {
    if (!restored.current) {
      restored.current = true
      useTabsStore.getState().restore(vaultPath, pathname)
      const path = activeTab(useTabsStore.getState()).path
      if (path !== pathname) {
        expected.current = path
        navigate(path, { replace: true })
      }
      return
    }
    if (expected.current !== null) {
      if (pathname !== expected.current) return
      expected.current = null
    }
    if (!isPrintPath(pathname)) useTabsStore.getState().setPath(pathname)
  }, [pathname, vaultPath, navigate])
}

/** Ctrl+T, Ctrl+W, Ctrl+Tab, Ctrl+1 to 9 and friends, wherever the focus is. */
export function useTabShortcuts(): void {
  const actions = useTabActions()
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const shortcut = tabShortcut(e)
      if (!shortcut) return
      e.preventDefault()
      e.stopPropagation()
      const store = useTabsStore.getState()
      if (shortcut === 'new') actions.openInNewTab('/')
      else if (shortcut === 'close') actions.close(store.activeId)
      else if (shortcut === 'next' || shortcut === 'prev') {
        const at = store.tabs.findIndex((t) => t.id === store.activeId)
        const step = shortcut === 'next' ? 1 : -1
        const target = store.tabs[(at + step + store.tabs.length) % store.tabs.length]
        if (target) actions.activate(target.id)
      } else {
        const target = tabAt({ tabs: store.tabs, activeId: store.activeId }, shortcut.index)
        if (target) actions.activate(target.id)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [actions])
}

type LinkProps = {
  onClick: (e: React.MouseEvent) => void
  onAuxClick: (e: React.MouseEvent) => void
  onMouseDown: (e: React.MouseEvent) => void
}

/**
 * Props that make a link open in a new tab on Ctrl/Cmd+click or middle-click, and leave a plain
 * click to the link. They must stop the browser's own handling, or Chromium would try to open a
 * window (which the app denies).
 */
export function useNewTabLinkProps(): (path: string) => LinkProps {
  const { openInNewTab } = useTabActions()
  return useCallback(
    (path) => ({
      onClick: (e) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault()
          openInNewTab(path)
        }
      },
      onAuxClick: (e) => {
        if (e.button !== 1) return
        e.preventDefault()
        openInNewTab(path)
      },
      // A middle-button press would start auto-scroll.
      onMouseDown: (e) => {
        if (e.button === 1) e.preventDefault()
      }
    }),
    [openInNewTab]
  )
}
