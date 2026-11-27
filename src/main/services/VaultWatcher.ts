import { watch, type FSWatcher } from 'chokidar'
import { isAbsolute, relative, sep } from 'path'
import type { VaultChange } from '../../shared/api'
import { VaultService } from './VaultService'

export type { VaultChange }

interface Options {
  /** Quiet period after the last file event before the vault is rescanned. */
  debounceMs?: number
  /** Longest a rescan may be postponed by a continuous stream of events (large syncs, noisy folders). */
  maxWaitMs?: number
  /** How often to check that the vault folder still exists and is readable. */
  healthMs?: number
}

/** True for the vault folder itself and anything below it. */
export function isInside(root: string, path: string): boolean {
  const rel = relative(root, path)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/**
 * Paths that never affect the index, judged relative to the vault root so a vault that happens to
 * live under a folder called "files" still works: our own index folder, image folders, and the
 * temp files left by atomic writes.
 */
export function createIgnore(root: string): (path: string) => boolean {
  return (path) => {
    if (path.endsWith('.tmp')) return true
    const segments = relative(root, path).split(sep)
    return segments.includes('.central-brain') || segments.includes('files')
  }
}

/**
 * Watches the vault folder for edits made outside the app (a text editor changing a note's
 * frontmatter, a note folder deleted in Explorer, files synced in). Events are debounced, then the
 * vault is rescanned; `onChange` fires only when the index actually changed, so the app's own
 * writes, which the index already reflects, stay quiet.
 */
export class VaultWatcher {
  private watcher: FSWatcher | null = null
  private timer: NodeJS.Timeout | null = null
  private healthTimer: NodeJS.Timeout | null = null
  private stopped = false
  private pendingSince = 0
  private readonly debounceMs: number
  private readonly maxWaitMs: number
  private readonly healthMs: number

  constructor(
    private readonly vault: VaultService,
    private readonly onChange: (change: VaultChange) => void,
    options: Options = {}
  ) {
    this.debounceMs = options.debounceMs ?? 300
    this.maxWaitMs = options.maxWaitMs ?? 2000
    this.healthMs = options.healthMs ?? 3000
  }

  /** Resolves once the initial scan is done and events will be reported. */
  start(): Promise<void> {
    this.stopped = false
    this.watcher = watch(this.vault.root, {
      ignoreInitial: true,
      ignored: createIgnore(this.vault.root),
      awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 50 }
    })
    // Once the vault folder is gone, chokidar starts watching its parent to notice it coming back.
    // Activity next to the vault must not count as a vault change.
    this.watcher.on('all', (_event, path) => {
      if (isInside(this.vault.root, path)) this.schedule()
    })
    // A watcher error must not crash the app; the next event or restart recovers.
    this.watcher.on('error', () => this.schedule())
    // File events cannot be relied on to report the vault folder itself vanishing (it depends on the
    // runtime and OS), nor an unplugged drive, so also check it periodically.
    this.healthTimer = setInterval(() => void this.checkHealth(), this.healthMs)
    this.healthTimer.unref()
    return new Promise((resolve) => this.watcher?.once('ready', () => resolve()))
  }

  async stop(): Promise<void> {
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (this.healthTimer) clearInterval(this.healthTimer)
    this.healthTimer = null
    const watcher = this.watcher
    this.watcher = null
    await watcher?.close()
  }

  private schedule(): void {
    if (this.stopped) return
    const now = Date.now()
    if (this.timer) clearTimeout(this.timer)
    else this.pendingSince = now
    // Wait for a quiet period, but never longer than maxWaitMs in total.
    const remaining = this.pendingSince + this.maxWaitMs - now
    this.timer = setTimeout(
      () => void this.rescan(),
      Math.max(0, Math.min(this.debounceMs, remaining))
    )
  }

  private async checkHealth(): Promise<void> {
    if (this.stopped || (await VaultService.isUsable(this.vault.root)) || this.stopped) return
    this.onChange('unavailable')
    // Report once; the owner closes the vault, which stops this watcher.
    if (this.healthTimer) clearInterval(this.healthTimer)
    this.healthTimer = null
  }

  private async rescan(): Promise<void> {
    this.timer = null
    try {
      const result = await this.vault.refresh()
      if (this.stopped || result === 'unchanged') return
      this.onChange(result)
    } catch {
      // A scan can fail while files are mid-change; the next event triggers another.
    }
  }
}
