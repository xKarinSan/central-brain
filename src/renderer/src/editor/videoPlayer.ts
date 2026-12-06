/**
 * A small client for the YouTube embed's message protocol, so the app can read the player's state
 * and control it without loading YouTube's script (which the page's CSP does not allow). It is the
 * protocol the official IFrame API speaks, but it is not documented, so everything that depends on
 * it is here.
 */
export interface Player {
  /** The latest time the player reported, in seconds, or null when it has reported none. */
  getTime(): number | null
  /** True while playing, false when paused or ended, null until the player has said. */
  isPlaying(): boolean | null
  isMuted(): boolean | null
  /** When the player last started, paused or stopped (ms since the epoch). */
  getStateSince(): number
  seekTo(seconds: number): void
  play(): void
  pause(): void
  mute(): void
  unmute(): void
  /** Turns the captions off, so they are not drawn over a snapshot. */
  hideCaptions(): void
  destroy(): void
}

export const PLAYER_ORIGIN = 'https://www.youtube-nocookie.com'

/** What a message from the player says. Each field is present only when the message carried it. */
export interface PlayerInfo {
  currentTime?: number
  /** YouTube's code: 1 is playing, 2 paused, 0 ended, 3 buffering. */
  playerState?: number
  muted?: boolean
}

/** The state in a message from the player, or null for any other message. */
export function parsePlayerInfo(data: unknown): PlayerInfo | null {
  let message: unknown = data
  if (typeof data === 'string') {
    try {
      message = JSON.parse(data)
    } catch {
      return null
    }
  }
  if (typeof message !== 'object' || message === null) return null
  const { event, info } = message as { event?: unknown; info?: unknown }
  if (event !== 'infoDelivery' && event !== 'initialDelivery') return null
  if (typeof info !== 'object' || info === null) return null
  const { currentTime, playerState, muted } = info as Record<string, unknown>
  const out: PlayerInfo = {}
  if (typeof currentTime === 'number' && Number.isFinite(currentTime) && currentTime >= 0)
    out.currentTime = currentTime
  if (typeof playerState === 'number' && Number.isInteger(playerState))
    out.playerState = playerState
  if (typeof muted === 'boolean') out.muted = muted
  return Object.keys(out).length > 0 ? out : null
}

export function createPlayer(iframe: HTMLIFrameElement): Player {
  let time: number | null = null
  let state: number | null = null
  let muted: boolean | null = null
  let stateSince = Date.now()

  const send = (payload: object): void => {
    iframe.contentWindow?.postMessage(JSON.stringify(payload), PLAYER_ORIGIN)
  }
  const command = (func: string, args: unknown[] = []): void =>
    send({ event: 'command', func, args })
  const listen = (): void => send({ event: 'listening', id: 1, channel: 'widget' })

  const onMessage = (e: MessageEvent): void => {
    if (e.source !== iframe.contentWindow || e.origin !== PLAYER_ORIGIN) return
    const info = parsePlayerInfo(e.data)
    if (!info) return
    if (info.currentTime !== undefined) time = info.currentTime
    if (info.muted !== undefined) muted = info.muted
    if (info.playerState !== undefined && info.playerState !== state) {
      state = info.playerState
      stateSince = Date.now()
    }
  }
  window.addEventListener('message', onMessage)
  iframe.addEventListener('load', listen)
  // The player may not be ready when the frame loads, so ask again until it has answered.
  const retry = setInterval(() => {
    if (time === null) listen()
  }, 1000)
  listen()

  return {
    getTime: () => time,
    isPlaying: () => (state === null ? null : state === 1 || state === 3),
    isMuted: () => muted,
    getStateSince: () => stateSince,
    seekTo: (seconds) => {
      command('seekTo', [Math.max(0, seconds), true])
      time = Math.max(0, seconds)
    },
    play: () => command('playVideo'),
    pause: () => command('pauseVideo'),
    mute: () => command('mute'),
    unmute: () => command('unMute'),
    hideCaptions: () => command('unloadModule', ['captions']),
    destroy: () => {
      clearInterval(retry)
      window.removeEventListener('message', onMessage)
      iframe.removeEventListener('load', listen)
    }
  }
}

// ---- the players on the page, so a snapshot can send its video to its moment ----

interface Entry {
  player: Player
  el: HTMLElement
}
const players = new Map<string, Set<Entry>>()

/** Makes a video's player findable by its id. Returns the function that removes it. */
export function registerPlayer(id: string, entry: Entry): () => void {
  const set = players.get(id) ?? new Set<Entry>()
  set.add(entry)
  players.set(id, set)
  return () => {
    set.delete(entry)
    if (set.size === 0) players.delete(id)
  }
}

/** True when a video with this id is on the page. */
export function hasPlayer(id: string): boolean {
  return players.has(id)
}

/**
 * Sends a video on the page to a time and brings it into view. With several blocks of the same
 * video it takes the nearest one above `from`, or the first. Returns false when there is none.
 */
export function seekVideo(id: string, seconds: number, from?: HTMLElement): boolean {
  const entries = [...(players.get(id) ?? [])]
  if (entries.length === 0) return false
  let pick = entries[0]
  if (from) {
    const above = entries.filter(
      (e) => e.el.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING
    )
    if (above.length > 0) pick = above[above.length - 1]
  }
  pick.el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  pick.player.seekTo(seconds)
  return true
}
