import { describe, expect, it } from 'vitest'
import { decodeDataImage, downloadImage, mapLimit, sniffImage } from './images'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1])
interface Reply {
  ok: boolean
  headers: { get(name: string): string | null }
  arrayBuffer(): Promise<ArrayBuffer>
}
const text = (s: string): Uint8Array => new TextEncoder().encode(s)

describe('sniffImage', () => {
  it('knows the formats a note can hold', () => {
    expect(sniffImage(PNG)).toBe('png')
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg')
    expect(sniffImage(text('GIF89a....'))).toBe('gif')
    expect(sniffImage(text('RIFF\0\0\0\0WEBPVP8 '))).toBe('webp')
    expect(sniffImage(text('  <svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe('svg')
    expect(sniffImage(text('<?xml version="1.0"?><svg/>'))).toBe('svg')
    expect(sniffImage(text('<!--[--><!--[0--><svg width="1"></svg>'))).toBe('svg')
  })

  it('refuses everything else, whatever it claims to be', () => {
    expect(sniffImage(text('<html><body>not an image</body></html>'))).toBeNull()
    expect(sniffImage(text('....ftypavif'))).toBeNull()
    expect(sniffImage(text('<!-- x --><html><svg></svg></html>'))).toBeNull()
    expect(sniffImage(new Uint8Array())).toBeNull()
  })
})

describe('decodeDataImage', () => {
  it('decodes a base64 image address and nothing else', () => {
    const b64 = Buffer.from(PNG).toString('base64')
    expect(decodeDataImage(`data:image/png;base64,${b64}`)).toEqual(PNG)
    expect(decodeDataImage('data:text/html;base64,AAAA')).toBeNull()
    expect(decodeDataImage('data:image/png,raw')).toBeNull()
  })
})

describe('downloadImage', () => {
  const reply = (bytes: Uint8Array, headers: Record<string, string> = {}, ok = true): Reply => ({
    ok,
    headers: { get: (n: string) => headers[n.toLowerCase()] ?? null },
    arrayBuffer: async () => {
      const copy = new ArrayBuffer(bytes.byteLength)
      new Uint8Array(copy).set(bytes)
      return copy
    }
  })
  const ok =
    (bytes: Uint8Array, headers: Record<string, string> = {}) =>
    async (): Promise<Reply> =>
      reply(bytes, headers)

  it('returns the bytes and type of a picture, sending the page as referrer', async () => {
    const seen: { referrer?: string; headers: Record<string, string> }[] = []
    const result = await downloadImage(
      'https://a.test/i',
      'https://a.test/page',
      async (_url, init) => {
        seen.push(init)
        return reply(PNG)
      }
    )
    expect(result).toEqual({ bytes: PNG, ext: 'png' })
    expect(seen[0]?.referrer).toBe('https://a.test/page')
    expect(seen[0]?.headers).not.toHaveProperty('Referer')
  })

  it('refuses a page served as an image, a failed request and too large a file', async () => {
    expect(await downloadImage('https://a.test/i', '', ok(text('<html>')))).toBeNull()
    expect(
      await downloadImage('https://a.test/i', '', async () => reply(PNG, {}, false))
    ).toBeNull()
    expect(
      await downloadImage('https://a.test/i', '', ok(PNG, { 'content-length': String(30e6) }))
    ).toBeNull()
  })

  it('never fetches anything but web addresses', async () => {
    let called = false
    const fetchFn = async (): Promise<Reply> => {
      called = true
      return reply(PNG)
    }
    expect(await downloadImage('file:///etc/passwd', '', fetchFn)).toBeNull()
    expect(await downloadImage('ftp://a.test/i.png', '', fetchFn)).toBeNull()
    expect(called).toBe(false)
  })

  it('decodes data addresses without the network', async () => {
    const url = `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`
    expect(await downloadImage(url, '', ok(PNG))).toEqual({ bytes: PNG, ext: 'png' })
  })

  it('gives up on a request that errors', async () => {
    expect(
      await downloadImage('https://a.test/i', '', async () => {
        throw new Error('offline')
      })
    ).toBeNull()
  })
})

describe('mapLimit', () => {
  it('keeps the order and never runs more than the limit at once', async () => {
    let running = 0
    let peak = 0
    const out = await mapLimit([1, 2, 3, 4, 5, 6], 2, async (n) => {
      running++
      peak = Math.max(peak, running)
      await new Promise((r) => setTimeout(r, 3))
      running--
      return n * 2
    })
    expect(out).toEqual([2, 4, 6, 8, 10, 12])
    expect(peak).toBeLessThanOrEqual(2)
  })
})
