import { BrowserWindow } from 'electron'
import { appWebPreferences, loadRenderer } from '../window'

const TIMEOUT_MS = 30_000

/**
 * Runs one drawing job on the /mcp-render page in a hidden window: converting Mermaid and drawing
 * pictures need a DOM. The input crosses as a JSON literal, never as code.
 */
export async function renderInWindow<T>(job: 'mermaid' | 'image', ...input: string[]): Promise<T> {
  const window = new BrowserWindow({
    show: false,
    width: 1200,
    height: 900,
    webPreferences: { ...appWebPreferences(), backgroundThrottling: false }
  })
  let timer: ReturnType<typeof setTimeout> | undefined
  const run = async (): Promise<T> => {
    await loadRenderer(window, '/mcp-render')
    const args = input.map((value) => JSON.stringify(value)).join(',')
    const result = (await window.webContents.executeJavaScript(`
      new Promise((done) => {
        const wait = () => (window.cbRender ? done() : setTimeout(wait, 50))
        wait()
      })
        .then(() => window.cbRender.${job}(${args}))
        .then((value) => ({ value }), (error) => ({ error: String(error?.message ?? error) }))
    `)) as { value?: T; error?: string }
    if (result.error !== undefined) throw new Error(result.error)
    return result.value as T
  }
  try {
    return await Promise.race([
      run(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Drawing took too long')), TIMEOUT_MS)
      })
    ])
  } finally {
    clearTimeout(timer)
    if (!window.isDestroyed()) window.destroy()
  }
}
