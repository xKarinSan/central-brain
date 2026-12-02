import { useLocation } from 'react-router-dom'
import { browserName, feedbackUrl, getSandboxControls, pageKind } from '../lib/sandbox'

/** Opens the GitHub feedback form, filled in with the version, browser and kind of page only. */
export function useOpenFeedback(): () => void {
  const { pathname } = useLocation()
  return () => {
    const controls = getSandboxControls()
    const url = feedbackUrl({
      version: controls?.version ?? 'unknown',
      commit: controls?.commit ?? 'unknown',
      browser: browserName(navigator.userAgent),
      page: pageKind(pathname)
    })
    window.open(url, '_blank', 'noopener')
  }
}
