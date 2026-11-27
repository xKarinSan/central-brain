import { describe, expect, it } from 'vitest'
import { relativeTime } from './relativeTime'

const now = Date.parse('2026-11-28T12:00:00Z')
const ago = (ms: number): string => new Date(now - ms).toISOString()
const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

describe('relativeTime', () => {
  it.each([
    [10_000, 'just now'],
    [2 * MIN, '2 min ago'],
    [HOUR, '1 hour ago'],
    [5 * HOUR, '5 hours ago'],
    [DAY, 'yesterday'],
    [3 * DAY, '3 days ago'],
    [8 * DAY, 'last week'],
    [15 * DAY, '2 weeks ago'],
    [40 * DAY, 'last month'],
    [90 * DAY, '3 months ago']
  ])('%i ms ago reads "%s"', (ms, text) => {
    expect(relativeTime(ago(ms), now)).toBe(text)
  })

  it('treats future timestamps as just now and invalid ones as empty', () => {
    expect(relativeTime(new Date(now + HOUR).toISOString(), now)).toBe('just now')
    expect(relativeTime('nope', now)).toBe('')
  })
})
