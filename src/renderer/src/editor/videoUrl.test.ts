import { describe, expect, it } from 'vitest'
import { embedUrl, formatTimestamp, parseStart, parseYouTube, timestampUrl } from './videoUrl'

const ID = 'dQw4w9WgXcQ'

describe('parseYouTube', () => {
  it.each([
    [`https://www.youtube.com/watch?v=${ID}`, 0],
    [`https://youtube.com/watch?v=${ID}&t=754`, 754],
    [`https://m.youtube.com/watch?v=${ID}&t=12m34s`, 754],
    [`https://youtu.be/${ID}`, 0],
    [`https://youtu.be/${ID}?t=90s`, 90],
    [`https://www.youtube.com/shorts/${ID}`, 0],
    [`https://www.youtube.com/embed/${ID}?start=5`, 5],
    [`https://www.youtube.com/live/${ID}`, 0],
    [`https://www.youtube-nocookie.com/embed/${ID}`, 0],
    [`https://www.youtube.com/watch?v=${ID}&list=PL123&index=2`, 0]
  ])('reads %s', (url, start) => {
    expect(parseYouTube(url)).toEqual({ id: ID, start })
  })

  it.each([
    'https://example.com/watch?v=' + ID,
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/',
    'https://www.youtube.com/channel/abc',
    `https://youtu.be/`,
    'not a url',
    `see https://youtu.be/${ID}`,
    `ftp://youtu.be/${ID}`
  ])('refuses %s', (url) => {
    expect(parseYouTube(url)).toBeNull()
  })
})

describe('timestamps', () => {
  it('parses start values', () => {
    expect(parseStart('754')).toBe(754)
    expect(parseStart('1h2m3s')).toBe(3723)
    expect(parseStart('abc')).toBe(0)
    expect(parseStart('')).toBe(0)
    expect(parseStart(null)).toBe(0)
  })
  it('formats', () => {
    expect(formatTimestamp(0)).toBe('0:00')
    expect(formatTimestamp(65.9)).toBe('1:05')
    expect(formatTimestamp(3723)).toBe('1:02:03')
    expect(formatTimestamp(-4)).toBe('0:00')
  })
  it('builds links', () => {
    expect(timestampUrl(ID, 754.8)).toBe(`https://youtu.be/${ID}?t=754`)
    expect(parseYouTube(timestampUrl(ID, 754))).toEqual({ id: ID, start: 754 })
    expect(embedUrl(ID, 0)).not.toContain('start=')
    expect(embedUrl(ID, 9)).toContain('start=9')
  })
})
