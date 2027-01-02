import { describe, expect, it } from 'vitest'
import { hasPendingWrites, trackWrite, writesSettled } from './pendingWrites'

describe('pendingWrites', () => {
  it('waits for every write, including one that fails', async () => {
    let finish = (): void => {}
    let fail = (): void => {}
    const first = trackWrite(new Promise<void>((resolve) => (finish = resolve)))
    const second = trackWrite(new Promise<void>((_, reject) => (fail = () => reject(new Error()))))
    second.catch(() => {})
    let settled = false
    const waiting = writesSettled().then(() => (settled = true))

    fail()
    await Promise.resolve()
    expect(settled).toBe(false)

    finish()
    await Promise.all([first, waiting])
    expect(settled).toBe(true)
    expect(hasPendingWrites()).toBe(false)
  })
})
