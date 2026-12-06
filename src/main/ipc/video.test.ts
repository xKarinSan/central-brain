import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ BrowserWindow: {}, ipcMain: {}, session: {} }))

import { checkRect, findPlayerFrame } from './video'

const frame = (url: string): Electron.WebFrameMain => ({ url }) as Electron.WebFrameMain
const player = (key: string): string =>
  `https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?enablejsapi=1&cbframe=${key}`

describe('findPlayerFrame', () => {
  it('finds the player with the key in its address', () => {
    const a = frame(player('aaaaaa111111'))
    const b = frame(player('bbbbbb222222'))
    expect(findPlayerFrame([frame('file:///index.html'), a, b], 'bbbbbb222222')).toBe(b)
  })
  it('ignores a frame from another host, even with the key', () => {
    const evil = frame('https://example.com/embed/x?cbframe=aaaaaa111111')
    expect(findPlayerFrame([evil], 'aaaaaa111111')).toBeNull()
  })
  it('is null when there is no such player or the address is not one', () => {
    expect(findPlayerFrame([frame('about:blank'), frame('')], 'aaaaaa111111')).toBeNull()
  })
})

describe('checkRect', () => {
  it('accepts a region inside the window and refuses the rest', () => {
    expect(checkRect({ x: 10, y: 10, width: 400, height: 300 }, 1000, 800)).toEqual({
      x: 10,
      y: 10,
      width: 400,
      height: 300
    })
    expect(checkRect({ x: 900, y: 10, width: 400, height: 300 }, 1000, 800)).toBeNull()
    expect(checkRect({ x: 0, y: 0, width: 5000, height: 300 }, 9000, 800)).toBeNull()
    expect(checkRect({ x: 0, y: 0, width: NaN, height: 300 }, 1000, 800)).toBeNull()
    expect(checkRect(null, 1000, 800)).toBeNull()
  })
})
