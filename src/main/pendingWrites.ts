/**
 * The page sends its unsaved edits as the window closes, and the app quits straight after. Without
 * waiting for them, the process exits before they reach the disk.
 */
const pending = new Set<Promise<unknown>>()

export function trackWrite<T>(write: Promise<T>): Promise<T> {
  pending.add(write)
  const done = (): void => void pending.delete(write)
  write.then(done, done)
  return write
}

export const hasPendingWrites = (): boolean => pending.size > 0

export async function writesSettled(): Promise<void> {
  while (pending.size > 0) await Promise.allSettled(pending)
}
