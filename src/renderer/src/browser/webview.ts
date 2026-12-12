/** The part of Electron's `<webview>` element the browser tab uses. */
export interface WebviewElement extends HTMLElement {
  loadURL(url: string): Promise<void>
  getURL(): string
  getTitle(): string
  getWebContentsId(): number
  goBack(): void
  goForward(): void
  canGoBack(): boolean
  canGoForward(): boolean
  reload(): void
  stop(): void
  setAudioMuted(muted: boolean): void
}

/** The session the main process gives every browser tab: in memory, so nothing is kept. */
export const BROWSER_PARTITION = 'cb-browser'
