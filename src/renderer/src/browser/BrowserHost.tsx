import { useEffect, useMemo } from 'react'
import { useLocation } from 'react-router-dom'
import { parseTabPath, useTabsStore } from '../store/tabsStore'
import { useBrowserStore } from '../store/browserStore'
import { BrowserPane } from './BrowserPane'

/** More open browser tabs than this keep pages running in the background, so the toolbar warns. */
export const MANY_BROWSER_TABS = 8

function browserIdOf(path: string): string | null {
  const target = parseTabPath(path)
  return target.kind === 'browser' ? target.id : null
}

/**
 * Holds the browser tabs' pages (plan 10). The router only mounts the page of the shown tab, which
 * would reload a website every time its tab is left, so the browser panes live here instead, one per
 * open browser tab, and are only hidden while another tab is shown. A closed tab's pane goes away,
 * and its page with it.
 */
export function BrowserHost(): React.JSX.Element {
  const tabs = useTabsStore((s) => s.tabs)
  const { pathname } = useLocation()
  const ids = useMemo(() => {
    const found = tabs.map((t) => browserIdOf(t.path)).filter((id): id is string => id !== null)
    return Array.from(new Set(found))
  }, [tabs])
  const shown = browserIdOf(pathname)

  useEffect(() => {
    useBrowserStore.getState().prune(ids)
  }, [ids])

  return (
    <>
      {ids.map((id) => (
        <BrowserPane key={id} id={id} active={id === shown} />
      ))}
    </>
  )
}
