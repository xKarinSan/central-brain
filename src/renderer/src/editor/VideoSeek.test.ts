// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { seekFromLink } from './VideoSeek'
import { registerPlayer, type Player } from './videoPlayer'

const ID = 'dQw4w9WgXcQ'
const fakePlayer = (): Player & { seekTo: ReturnType<typeof vi.fn> } =>
  ({ seekTo: vi.fn() }) as unknown as Player & { seekTo: ReturnType<typeof vi.fn> }

const offs: (() => void)[] = []
afterEach(() => offs.splice(0).forEach((off) => off()))

function videoOnPage(id: string): { player: ReturnType<typeof fakePlayer>; link: HTMLElement } {
  const el = document.createElement('iframe')
  el.scrollIntoView = vi.fn()
  const link = document.createElement('a')
  document.body.append(el, link)
  const player = fakePlayer()
  offs.push(registerPlayer(id, { player, el }))
  return { player, link }
}

describe('seekFromLink', () => {
  it('moves the video to the time in the link', () => {
    const { player, link } = videoOnPage(ID)
    expect(seekFromLink(`https://youtu.be/${ID}?t=754`, link)).toBe(true)
    expect(player.seekTo).toHaveBeenCalledWith(754)
  })
  it('does nothing for a video that is not on the page', () => {
    const { player, link } = videoOnPage(ID)
    expect(seekFromLink('https://youtu.be/aaaaaaaaaaa?t=5', link)).toBe(false)
    expect(player.seekTo).not.toHaveBeenCalled()
  })
  it('does nothing for a link that is not a YouTube one', () => {
    const { link } = videoOnPage(ID)
    expect(seekFromLink('https://example.com', link)).toBe(false)
  })
})
