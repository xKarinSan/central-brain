import type { Sandbox } from './api'

const CHANNEL = 'central-brain-sandbox'
/** Writes come in bursts (a save is several files); tell the other tabs once the burst is over. */
const SEND_DELAY_MS = 100
const RECEIVE_DELAY_MS = 150

/**
 * Keeps two tabs on the same vault in step. Each tab holds the vault in memory, so after one saves
 * it tells the others, and they read storage again and refresh their sidebar. (The app does the
 * same for edits made outside it, with the file watcher.) Returns a function that stops it.
 */
export function startTabSync(sandbox: Sandbox): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {}
  const channel = new BroadcastChannel(CHANNEL)
  let send: ReturnType<typeof setTimeout> | undefined
  let receive: ReturnType<typeof setTimeout> | undefined

  const stopWatching = sandbox.fs.onWrite(() => {
    clearTimeout(send)
    send = setTimeout(() => channel.postMessage('changed'), SEND_DELAY_MS)
  })
  channel.onmessage = () => {
    clearTimeout(receive)
    receive = setTimeout(() => void sandbox.syncFromStorage().catch(() => {}), RECEIVE_DELAY_MS)
  }

  return () => {
    stopWatching()
    clearTimeout(send)
    clearTimeout(receive)
    channel.close()
  }
}
