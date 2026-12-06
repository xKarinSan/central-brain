import type { Player } from './videoPlayer'

/**
 * How long YouTube keeps its title, buttons and "More videos" over a video after the last activity.
 * Measured: still there 4 s after pressing play, gone by 4.6 s. A paused player never hides them.
 */
export const OVERLAY_MS = 4500
const GIVE_UP_MS = 15_000

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

async function until(done: () => boolean, limit: number): Promise<boolean> {
  const started = Date.now()
  while (!done()) {
    if (Date.now() - started > limit) return false
    await sleep(50)
  }
  return true
}

/**
 * Runs `capture` while the player shows only the picture. A video that has been playing with nobody
 * over it for long enough is clean already. Otherwise (paused, or just started, or the pointer was
 * on it) the video goes back a few seconds and plays muted until the overlay has faded and it is
 * back at the moment, then the picture is taken and the player is put back as it was.
 *
 * `quietSince` is when the pointer last left the video (Infinity while it is over it). Resolves with
 * the picture and the time of the frame in it, which is the moment the video was at, or a little
 * after it when that moment is within a few seconds of the start.
 */
export async function withCleanFrame<T>(
  player: Player,
  quietSince: number,
  capture: () => Promise<T>
): Promise<{ value: T; seconds: number }> {
  const target = player.getTime() ?? 0
  const playing = player.isPlaying() === true
  const quietFor = Date.now() - Math.max(quietSince, player.getStateSince())
  if (playing && quietFor >= OVERLAY_MS) {
    const seconds = player.getTime() ?? target
    return { value: await capture(), seconds }
  }

  const wasMuted = player.isMuted() === true
  if (!wasMuted) player.mute()
  player.hideCaptions()
  player.seekTo(Math.max(0, target - OVERLAY_MS / 1000))
  player.play()
  const began = Date.now()
  try {
    await until(
      () => Date.now() - began >= OVERLAY_MS && (player.getTime() ?? 0) >= target - 0.05,
      GIVE_UP_MS
    )
    const seconds = player.getTime() ?? target
    return { value: await capture(), seconds }
  } finally {
    if (!wasMuted) player.unmute()
    if (!playing) {
      player.pause()
      player.seekTo(target)
    }
  }
}
