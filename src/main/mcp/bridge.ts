import { randomUUID } from 'crypto'
import type { McpEvent } from '../../shared/mcp'

type Request = Extract<McpEvent, { requestId: string }>
type WithoutId<T> = T extends unknown ? Omit<T, 'requestId'> : never
export type Ask = WithoutId<Exclude<Request, { type: 'confirm-cancel' }>>

/** What came of a request: the page's yes or no, or why there was none. */
export type Answer = 'yes' | 'no' | 'timeout' | 'no-window'

/** Messages to the app window and its answers. */
export class Bridge {
  private readonly waiting = new Map<string, (answer: Answer) => void>()

  /** `send` returns false when there is no window to send to. */
  constructor(private readonly send: (event: McpEvent) => boolean) {}

  tell(event: McpEvent): void {
    this.send(event)
  }

  ask(request: Ask, timeoutMs: number, signal?: AbortSignal): Promise<Answer> {
    const requestId = randomUUID()
    return new Promise((resolve) => {
      if (signal?.aborted) return resolve('timeout')
      const finish = (answer: Answer): void => {
        if (!this.waiting.delete(requestId)) return
        clearTimeout(timer)
        signal?.removeEventListener('abort', abort)
        // A dialog that is still open must not be answerable any more.
        if (answer === 'timeout' && request.type === 'confirm')
          this.send({ type: 'confirm-cancel', requestId })
        resolve(answer)
      }
      const abort = (): void => finish('timeout')
      const timer = setTimeout(abort, timeoutMs)
      signal?.addEventListener('abort', abort)
      this.waiting.set(requestId, finish)
      if (!this.send({ ...request, requestId } as McpEvent)) finish('no-window')
    })
  }

  reply(requestId: string, ok: boolean): void {
    this.waiting.get(requestId)?.(ok ? 'yes' : 'no')
  }

  /** The window went away or was reloaded: nothing it was asked can be answered. */
  dropAll(): void {
    for (const finish of [...this.waiting.values()]) finish('no')
  }
}
