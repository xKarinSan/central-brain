import { describe, expect, it } from 'vitest'
import { parsePlayerInfo } from './videoPlayer'

describe('parsePlayerInfo', () => {
  it('reads the state from an info delivery, as text or as an object', () => {
    const msg = { event: 'infoDelivery', info: { currentTime: 12.5, playerState: 1, muted: false } }
    expect(parsePlayerInfo(JSON.stringify(msg))).toEqual({
      currentTime: 12.5,
      playerState: 1,
      muted: false
    })
    expect(parsePlayerInfo(msg)).toEqual({ currentTime: 12.5, playerState: 1, muted: false })
    expect(parsePlayerInfo({ event: 'initialDelivery', info: { currentTime: 0 } })).toEqual({
      currentTime: 0
    })
  })
  it('keeps only what a message carries', () => {
    expect(parsePlayerInfo({ event: 'infoDelivery', info: { playerState: 2 } })).toEqual({
      playerState: 2
    })
  })
  it('ignores everything else', () => {
    expect(parsePlayerInfo('not json')).toBeNull()
    expect(parsePlayerInfo(null)).toBeNull()
    expect(parsePlayerInfo({ event: 'onReady' })).toBeNull()
    expect(parsePlayerInfo({ event: 'infoDelivery', info: { volume: 5 } })).toBeNull()
    expect(parsePlayerInfo({ event: 'infoDelivery', info: { currentTime: -1 } })).toBeNull()
    expect(parsePlayerInfo({ event: 'infoDelivery', info: { currentTime: NaN } })).toBeNull()
  })
})
