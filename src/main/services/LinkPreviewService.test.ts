import { mkdtemp, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LinkPreviewService, normalizeUrl } from './LinkPreviewService'

const PAGE = `<html><head>
  <meta property="og:title" content="Electron">
  <meta property="og:description" content="Build desktop apps">
  <meta property="og:image" content="/card.png">
</head></html>`
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])

let dir: string
let cacheFile: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'cb-link-'))
  cacheFile = join(dir, 'link-previews.json')
})
const created: LinkPreviewService[] = []
afterEach(async () => {
  await Promise.all(created.splice(0).map((svc) => svc.flush())) // let cache writes finish first
  await rm(dir, { recursive: true, force: true })
})

type Route = { status?: number; type?: string; body?: string | Uint8Array; location?: string }

/** A fake network: a table of URL -> response, and a log of what was requested. */
function network(routes: Record<string, Route | Error>): {
  fetch: typeof fetch
  calls: string[]
} {
  const calls: string[] = []
  const fakeFetch = (async (input: string | URL | Request) => {
    const url = String(input)
    calls.push(url)
    const route = routes[url]
    if (!route)
      return new Response('not found', { status: 404, headers: { 'content-type': 'text/plain' } })
    if (route instanceof Error) throw route
    const headers: Record<string, string> = {
      'content-type': route.type ?? 'text/html; charset=utf-8'
    }
    if (route.location) headers.location = route.location
    return new Response((route.body ?? '') as BodyInit, { status: route.status ?? 200, headers })
  }) as typeof fetch
  return { fetch: fakeFetch, calls }
}

const publicDns = async (): Promise<string[]> => ['93.184.216.34']

function service(
  routes: Record<string, Route | Error>,
  extra: { resolve?: (h: string) => Promise<string[]>; now?: () => number } = {}
): { svc: LinkPreviewService; calls: string[] } {
  const net = network(routes)
  const svc = new LinkPreviewService({
    cacheFile,
    fetch: net.fetch,
    resolve: extra.resolve ?? publicDns,
    now: extra.now
  })
  created.push(svc)
  return { svc, calls: net.calls }
}

describe('preview', () => {
  it('asks YouTube for a video through oEmbed, since its page is too big to read', async () => {
    const oembed = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    )}`
    const { svc, calls } = service({
      [oembed]: {
        type: 'application/json',
        body: JSON.stringify({ title: 'A song', author_name: 'A band' })
      },
      'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg': { type: 'image/jpeg', body: PNG }
    })
    const p = await svc.preview('https://youtu.be/dQw4w9WgXcQ?t=5')
    expect(p).toMatchObject({ title: 'A song', description: 'A band', host: 'youtube.com' })
    expect(p?.image).toMatch(/^data:image\/jpeg;base64,/)
    expect(calls.some((c) => c.includes('youtu.be'))).toBe(false)
  })

  it('returns title, description, host and the image as a data URI', async () => {
    const { svc } = service({
      'https://www.electronjs.org/': { body: PAGE },
      'https://www.electronjs.org/card.png': { type: 'image/png', body: PNG }
    })
    const p = await svc.preview('https://www.electronjs.org/')
    expect(p).toMatchObject({
      url: 'https://www.electronjs.org/',
      title: 'Electron',
      description: 'Build desktop apps',
      host: 'electronjs.org'
    })
    expect(p?.image).toBe(`data:image/png;base64,${Buffer.from(PNG).toString('base64')}`)
  })

  it('still returns the card when the image is missing, too big or not an image', async () => {
    for (const image of [
      undefined,
      { type: 'image/png', body: new Uint8Array(400 * 1024) },
      { type: 'text/html', body: '<html>' }
    ]) {
      const routes: Record<string, Route> = { 'https://x.com/': { body: PAGE } }
      if (image) routes['https://x.com/card.png'] = image
      const p = await service(routes).svc.preview('https://x.com/')
      expect(p?.title).toBe('Electron')
      expect(p?.image).toBeNull()
    }
  })

  it('follows redirects, checking each hop, and reports the final host', async () => {
    const { svc, calls } = service({
      'http://short.example.com/a': { status: 301, location: 'https://www.long.example.org/page' },
      'https://www.long.example.org/page': { body: PAGE }
    })
    const p = await svc.preview('http://short.example.com/a')
    expect(p?.host).toBe('long.example.org')
    expect(calls).toEqual([
      'http://short.example.com/a',
      'https://www.long.example.org/page',
      'https://www.long.example.org/card.png'
    ])
  })

  it('gives up after too many redirects and on redirect loops', async () => {
    const { svc } = service({ 'https://a.com/': { status: 302, location: 'https://a.com/' } })
    expect(await svc.preview('https://a.com/')).toBeNull()
  })

  it('returns null for pages with nothing to show, non-HTML, errors and network failures', async () => {
    const { svc } = service({
      'https://a.com/empty': { body: '<html><body>hi</body></html>' },
      'https://a.com/pdf': { type: 'application/pdf', body: '%PDF' },
      'https://a.com/err': { status: 500, body: 'x' },
      'https://a.com/down': new Error('ECONNREFUSED')
    })
    for (const path of ['empty', 'pdf', 'err', 'down', 'missing'])
      expect(await svc.preview(`https://a.com/${path}`)).toBeNull()
  })

  it('decodes the page in its declared charset', async () => {
    const latin1 = new Uint8Array([
      ...Buffer.from('<head><meta property="og:title" content="Caf'),
      0xe9,
      ...Buffer.from('"></head>')
    ])
    const { svc } = service({
      'https://a.com/': { type: 'text/html; charset=ISO-8859-1', body: latin1 }
    })
    expect((await svc.preview('https://a.com/'))?.title).toBe('Café')
  })

  it('ignores the #fragment so one page is one cache entry', async () => {
    const { svc, calls } = service({ 'https://a.com/p': { body: PAGE } })
    await svc.preview('https://a.com/p#one')
    await svc.preview('https://a.com/p#two')
    expect(calls.filter((c) => c === 'https://a.com/p')).toHaveLength(1)
  })
})

describe('what is never fetched', () => {
  const routes = { 'http://127.0.0.1/': { body: PAGE }, 'http://localhost/': { body: PAGE } }

  it('refuses private, loopback and local addresses and names', async () => {
    const { svc, calls } = service(routes)
    for (const url of [
      'http://127.0.0.1/',
      'http://localhost/',
      'http://10.0.0.5/admin',
      'http://192.168.1.1/',
      'http://169.254.169.254/latest/meta-data/',
      'http://[::1]/',
      'http://printer.local/',
      'http://intranet/'
    ])
      expect(await svc.preview(url)).toBeNull()
    expect(calls).toEqual([])
  })

  it('refuses a public-looking name that resolves to a private address, or to a mix', async () => {
    for (const answer of [['10.0.0.1'], ['93.184.216.34', '192.168.0.9'], []]) {
      const { svc, calls } = service(
        { 'https://sneaky.example.com/': { body: PAGE } },
        { resolve: async () => answer }
      )
      expect(await svc.preview('https://sneaky.example.com/')).toBeNull()
      expect(calls).toEqual([])
    }
  })

  it('refuses a redirect into a private address', async () => {
    const { svc, calls } = service({
      'https://a.com/': { status: 302, location: 'http://192.168.1.1/router' }
    })
    expect(await svc.preview('https://a.com/')).toBeNull()
    expect(calls).toEqual(['https://a.com/'])
  })

  it('refuses a page image that points at a private address', async () => {
    const { svc, calls } = service({
      'https://a.com/': {
        body: '<head><meta property="og:title" content="T"><meta property="og:image" content="http://10.0.0.1/x.png"></head>'
      }
    })
    const p = await svc.preview('https://a.com/')
    expect(p?.title).toBe('T')
    expect(p?.image).toBeNull()
    expect(calls).toEqual(['https://a.com/'])
  })

  it('refuses other ports, credentials in the URL, and other schemes', async () => {
    const { svc, calls } = service({})
    for (const url of [
      'https://a.com:8443/',
      'http://a.com:22/',
      'https://user:pw@a.com/',
      'ftp://a.com/',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'not a url',
      ''
    ])
      expect(await svc.preview(url)).toBeNull()
    expect(calls).toEqual([])
  })
})

describe('caching', () => {
  it('serves a fresh entry without asking the site again, and shares in-flight requests', async () => {
    const { svc, calls } = service({ 'https://a.com/': { body: PAGE } })
    const [a, b] = await Promise.all([svc.preview('https://a.com/'), svc.preview('https://a.com/')])
    expect(a).toEqual(b)
    await svc.preview('https://a.com/')
    expect(calls.filter((c) => c === 'https://a.com/')).toHaveLength(1)
  })

  it('keeps the cache on disk so a new session works offline', async () => {
    const online = service({ 'https://a.com/': { body: PAGE } })
    await online.svc.preview('https://a.com/')
    await online.svc.flush()
    expect(JSON.parse(await readFile(cacheFile, 'utf8'))['https://a.com/'].data.title).toBe(
      'Electron'
    )

    const offline = service({ 'https://a.com/': new Error('offline') })
    expect((await offline.svc.preview('https://a.com/'))?.title).toBe('Electron')
    expect(offline.calls).toEqual([])
  })

  it('refreshes after a week, and falls back to the old entry when the refresh fails', async () => {
    let time = 1_000_000
    const first = service({ 'https://a.com/': { body: PAGE } }, { now: () => time })
    await first.svc.preview('https://a.com/')
    await first.svc.flush()

    time += 8 * 24 * 60 * 60 * 1000
    const stale = service({ 'https://a.com/': new Error('offline') }, { now: () => time })
    expect((await stale.svc.preview('https://a.com/'))?.title).toBe('Electron')
    expect(stale.calls).toEqual(['https://a.com/']) // it did try

    const changed = service(
      { 'https://a.com/': { body: '<head><meta property="og:title" content="New title"></head>' } },
      { now: () => time }
    )
    expect((await changed.svc.preview('https://a.com/'))?.title).toBe('New title')
  })

  it('does not hammer a site that just failed', async () => {
    let time = 0
    const { svc, calls } = service({ 'https://a.com/': new Error('down') }, { now: () => time })
    await svc.preview('https://a.com/')
    await svc.preview('https://a.com/')
    expect(calls).toHaveLength(1)
    time += 6 * 60 * 1000
    await svc.preview('https://a.com/')
    expect(calls).toHaveLength(2)
  })

  it('starts empty when the cache file is corrupt', async () => {
    await writeFile(cacheFile, '{not json')
    const { svc } = service({ 'https://a.com/': { body: PAGE } })
    expect((await svc.preview('https://a.com/'))?.title).toBe('Electron')
  })
})

describe('normalizeUrl', () => {
  it('drops the fragment and accepts only http(s)', () => {
    expect(normalizeUrl('https://a.com/p?q=1#top')).toBe('https://a.com/p?q=1')
    expect(normalizeUrl('  https://a.com  ')).toBe('https://a.com/')
    expect(normalizeUrl('mailto:a@b.c')).toBeNull()
    expect(normalizeUrl('https://a.com/' + 'x'.repeat(2100))).toBeNull()
  })
})
