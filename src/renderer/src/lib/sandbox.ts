/**
 * The web sandbox: the same app running in a browser (see docs/plans/backlog/06-web-sandbox.md).
 * `isSandbox` is a build-time constant, false in the Electron app, so everything behind it is
 * removed from that build.
 */
export const isSandbox: boolean = __SANDBOX__

const REPO = 'https://github.com/xKarinSan/central-brain'

/** What the sandbox page hands the app at start-up. */
export interface SandboxControls {
  /** Deletes the visitor's vault. The page reloads afterwards, which seeds it again. */
  reset(): Promise<void>
  /** Where the work is saved: in the browser's IndexedDB, or (when that is blocked) only in memory. */
  storage: 'browser' | 'memory'
  version: string
  commit: string
}

let controls: SandboxControls | null = null

export function setSandboxControls(next: SandboxControls): void {
  controls = next
}

export function getSandboxControls(): SandboxControls | null {
  return controls
}

/** A short browser name and major version from the user agent, e.g. "Firefox 133". */
export function browserName(userAgent: string): string {
  const pick = (re: RegExp, name: string): string | null => {
    const m = re.exec(userAgent)
    return m ? `${name} ${m[1]}` : null
  }
  return (
    pick(/Edg\/(\d+)/, 'Edge') ??
    pick(/OPR\/(\d+)/, 'Opera') ??
    pick(/Firefox\/(\d+)/, 'Firefox') ??
    pick(/Chrome\/(\d+)/, 'Chrome') ??
    pick(/Version\/(\d+)[^ ]* .*Safari/, 'Safari') ??
    'Unknown browser'
  )
}

/** Which kind of page the visitor is on, from the router path. Never anything they wrote. */
export function pageKind(pathname: string): string {
  const first = pathname.split('/').filter(Boolean)[0]
  return first === 'note' ||
    first === 'diagram' ||
    first === 'project' ||
    first === 'archived' ||
    first === 'browser'
    ? first
    : 'home'
}

/**
 * The link that opens a new GitHub issue from the feedback form, with the version, browser and page
 * kind filled in. Only those: never note text, titles or ids.
 */
export function feedbackUrl(info: {
  version: string
  commit: string
  browser: string
  page: string
}): string {
  const params = new URLSearchParams({
    template: 'sandbox-feedback.yml',
    labels: 'sandbox-feedback',
    version: `${info.version} (${info.commit})`,
    browser: info.browser,
    page: info.page
  })
  return `${REPO}/issues/new?${params.toString()}`
}

/** Where "Get the desktop app" goes. */
export const DESKTOP_APP_URL = `${REPO}#run-it`
