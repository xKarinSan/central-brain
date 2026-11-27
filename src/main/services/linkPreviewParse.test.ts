import { describe, expect, it } from 'vitest'
import {
  detectCharset,
  isBlockedHostname,
  isPublicAddress,
  parsePreview,
  resolveHttpUrl
} from './linkPreviewParse'

const BASE = 'https://www.electronjs.org/docs/latest'

describe('parsePreview', () => {
  it('reads Open Graph tags', () => {
    const html = `<html><head>
      <meta property="og:title" content="Electron | Build apps">
      <meta property="og:description" content="Cross-platform desktop apps.">
      <meta property="og:image" content="https://cdn.example.com/card.png">
    </head><body>ignored</body></html>`
    expect(parsePreview(html, BASE)).toEqual({
      title: 'Electron | Build apps',
      description: 'Cross-platform desktop apps.',
      image: 'https://cdn.example.com/card.png'
    })
  })

  it('falls back to Twitter tags, then <title> and the description meta', () => {
    expect(
      parsePreview(
        '<head><meta name="twitter:title" content="T"><meta name="twitter:image" content="/i.png"></head>',
        BASE
      )
    ).toMatchObject({ title: 'T', image: 'https://www.electronjs.org/i.png' })
    expect(
      parsePreview(
        '<head><title>  Plain\n title </title><meta name="description" content="D"></head>',
        BASE
      )
    ).toMatchObject({ title: 'Plain title', description: 'D', image: null })
  })

  it('prefers Open Graph over the plain tags and takes the first of a repeated tag', () => {
    const html = `<head><title>Plain</title><meta property="og:title" content="First"><meta property="og:title" content="Second"></head>`
    expect(parsePreview(html, BASE).title).toBe('First')
  })

  it('handles single quotes, unquoted values, either attribute order and self-closing tags', () => {
    const html = `<head>
      <meta content='Single' property='og:title' />
      <meta property=og:description content=Unquoted>
    </head>`
    expect(parsePreview(html, BASE)).toMatchObject({ title: 'Single', description: 'Unquoted' })
  })

  it('decodes entities and collapses whitespace', () => {
    const html = `<head><meta property="og:title" content="Tom &amp; Jerry&#39;s &quot;Show&quot; &#x2014; &mdash;"></head>`
    expect(parsePreview(html, BASE).title).toBe('Tom & Jerry\'s "Show" — —')
  })

  it('shortens very long text', () => {
    const long = 'x'.repeat(500)
    const parsed = parsePreview(
      `<head><meta property="og:description" content="${long}"></head>`,
      BASE
    )
    expect(parsed.description.length).toBe(300)
    expect(parsed.description.endsWith('…')).toBe(true)
  })

  it('ignores tags in comments and everything after </head>', () => {
    const html = `<head><!-- <meta property="og:title" content="Hidden"> --><title>Real</title></head><body><meta property="og:title" content="Body"></body>`
    expect(parsePreview(html, BASE).title).toBe('Real')
  })

  it('rejects images that are not http(s)', () => {
    for (const image of ['javascript:alert(1)', 'data:image/png;base64,AAAA', 'file:///etc/passwd'])
      expect(
        parsePreview(`<head><meta property="og:image" content="${image}"></head>`, BASE).image
      ).toBeNull()
  })

  it('returns empty values for a page with nothing useful', () => {
    expect(parsePreview('<html><body>hi</body></html>', BASE)).toEqual({
      title: '',
      description: '',
      image: null
    })
  })
})

describe('resolveHttpUrl', () => {
  it('resolves relative URLs and refuses other schemes', () => {
    expect(resolveHttpUrl('/a.png', 'https://x.com/p/q')).toBe('https://x.com/a.png')
    expect(resolveHttpUrl('//cdn.x.com/a.png', 'https://x.com/')).toBe('https://cdn.x.com/a.png')
    expect(resolveHttpUrl('ftp://x.com/a', 'https://x.com/')).toBeNull()
    expect(resolveHttpUrl(undefined, 'https://x.com/')).toBeNull()
  })
})

describe('detectCharset', () => {
  it('prefers the header, then <meta charset>', () => {
    expect(detectCharset('text/html; charset=ISO-8859-1', '<meta charset="utf-8">')).toBe(
      'ISO-8859-1'
    )
    expect(detectCharset('text/html', '<meta charset="shift_jis">')).toBe('shift_jis')
    expect(
      detectCharset(
        'text/html',
        '<meta http-equiv="Content-Type" content="text/html; charset=windows-1252">'
      )
    ).toBe('windows-1252')
    expect(detectCharset(null, '<head></head>')).toBeNull()
  })
})

describe('isPublicAddress', () => {
  it('accepts public addresses', () => {
    for (const ip of [
      '8.8.8.8',
      '93.184.216.34',
      '172.15.0.1',
      '172.32.0.1',
      '2606:4700:4700::1111'
    ])
      expect(isPublicAddress(ip)).toBe(true)
  })

  it('rejects loopback, private, link-local, carrier-grade NAT and reserved IPv4', () => {
    for (const ip of [
      '0.0.0.0',
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '198.18.0.1',
      '224.0.0.1',
      '255.255.255.255'
    ])
      expect(isPublicAddress(ip)).toBe(false)
  })

  it('rejects loopback, unique-local, link-local and multicast IPv6, and IPv4 mapped into IPv6', () => {
    for (const ip of [
      '::1',
      '::',
      'fc00::1',
      'fd12:3456::1',
      'fe80::1',
      'ff02::1',
      '::ffff:127.0.0.1',
      '::ffff:10.0.0.1'
    ])
      expect(isPublicAddress(ip)).toBe(false)
    expect(isPublicAddress('::ffff:8.8.8.8')).toBe(true)
  })

  it('rejects things that are not addresses', () => {
    for (const bad of ['', 'example.com', '999.1.1.1', '1.2.3'])
      expect(isPublicAddress(bad)).toBe(false)
  })
})

describe('isBlockedHostname', () => {
  it('blocks local names and single-label names, not ordinary hosts or IP literals', () => {
    for (const host of [
      'localhost',
      'app.localhost',
      'printer.local',
      'db.internal',
      'nas.lan',
      'intranet',
      'LOCALHOST.'
    ])
      expect(isBlockedHostname(host)).toBe(true)
    for (const host of ['example.com', 'www.electronjs.org', '8.8.8.8'])
      expect(isBlockedHostname(host)).toBe(false)
  })
})
