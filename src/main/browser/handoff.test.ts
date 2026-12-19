import { describe, expect, it } from 'vitest'
import {
  HandoffError,
  HandoffSession,
  checkHandoffBody,
  cookieMatchesHost,
  createCode,
  formatPairing,
  normalizeCode,
  toElectronCookie,
  type HandoffCookie
} from './handoff'

const cookie = (over: Partial<HandoffCookie> = {}): HandoffCookie => ({
  name: 'sid',
  value: 'abc',
  domain: 'www.example.com',
  hostOnly: true,
  path: '/',
  secure: true,
  httpOnly: true,
  sameSite: 'lax',
  session: false,
  expirationDate: 2_000_000_000,
  ...over
})

describe('pairing code', () => {
  it('is 8 characters from the Crockford alphabet', () => {
    for (let i = 0; i < 50; i++) expect(createCode()).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}$/)
  })

  it('is formatted as port-XXXX-XXXX and typed back in any form', () => {
    expect(formatPairing(51234, 'ABCD1234')).toBe('51234-ABCD-1234')
    expect(normalizeCode(' abcd-1234 ')).toBe('ABCD1234')
  })
})

describe('HandoffSession', () => {
  it('accepts the right code once', () => {
    const s = new HandoffSession('ABCD1234')
    expect(s.check('abcd-1234')).toBe('ok')
    expect(s.check('ABCD1234')).toBe('used')
  })

  it('refuses a wrong code and locks after 5 wrong tries', () => {
    const s = new HandoffSession('ABCD1234')
    for (let i = 0; i < 4; i++) expect(s.check('NOPE0000')).toBe('wrong')
    expect(s.check('NOPE0000')).toBe('locked')
    expect(s.check('ABCD1234')).toBe('locked')
  })

  it('expires', () => {
    let t = 1000
    const s = new HandoffSession('ABCD1234', 60_000, 5, () => t)
    t += 60_000
    expect(s.check('ABCD1234')).toBe('expired')
  })
})

describe('cookieMatchesHost', () => {
  it('matches the same host and, for domain cookies, parent domains', () => {
    expect(cookieMatchesHost(cookie(), 'www.example.com')).toBe(true)
    expect(
      cookieMatchesHost(cookie({ domain: '.example.com', hostOnly: false }), 'www.example.com')
    ).toBe(true)
  })

  it('drops a host-only cookie of a parent, siblings, other sites and bare TLDs', () => {
    expect(cookieMatchesHost(cookie({ domain: 'example.com' }), 'www.example.com')).toBe(false)
    expect(cookieMatchesHost(cookie({ domain: 'api.example.com' }), 'www.example.com')).toBe(false)
    expect(
      cookieMatchesHost(cookie({ domain: '.google.com', hostOnly: false }), 'www.example.com')
    ).toBe(false)
    expect(cookieMatchesHost(cookie({ domain: '.com', hostOnly: false }), 'www.example.com')).toBe(
      false
    )
  })
})

describe('checkHandoffBody', () => {
  const body = (over: Record<string, unknown> = {}): unknown => ({
    code: 'ABCD1234',
    url: 'https://www.example.com/login',
    cookies: [cookie(), cookie({ name: 'g', domain: '.google.com', hostOnly: false })],
    ...over
  })

  it('keeps only the cookies the site would receive', () => {
    const result = checkHandoffBody(body(), 'www.example.com')
    expect(result.cookies.map((c) => c.name)).toEqual(['sid'])
    expect(result.code).toBe('ABCD1234')
  })

  it('refuses a login for another site', () => {
    expect(() => checkHandoffBody(body({ url: 'https://evil.test/' }), 'www.example.com')).toThrow(
      HandoffError
    )
  })

  it('refuses unreadable bodies and non-web addresses', () => {
    expect(() => checkHandoffBody(null, 'a.com')).toThrow(HandoffError)
    expect(() => checkHandoffBody(body({ cookies: 'x' }), 'www.example.com')).toThrow(HandoffError)
    expect(() => checkHandoffBody(body({ url: 'file:///etc' }), 'www.example.com')).toThrow(
      HandoffError
    )
  })

  it('skips malformed cookies', () => {
    const result = checkHandoffBody(
      body({
        cookies: [
          { name: 1 },
          cookie({ path: 'x' }),
          cookie({ expirationDate: undefined }),
          cookie()
        ]
      }),
      'www.example.com'
    )
    expect(result.cookies).toHaveLength(1)
  })
})

describe('toElectronCookie', () => {
  const page = 'https://www.example.com/login'

  it('gives a host-only cookie no domain', () => {
    const c = toElectronCookie(cookie(), page)
    expect(c.domain).toBeUndefined()
    expect(c.url).toBe('https://www.example.com/')
    expect(c.expirationDate).toBe(2_000_000_000)
  })

  it('gives a domain cookie its dotted domain, but never a __Host- cookie', () => {
    expect(toElectronCookie(cookie({ domain: 'example.com', hostOnly: false }), page).domain).toBe(
      '.example.com'
    )
    expect(
      toElectronCookie(cookie({ name: '__Host-id', domain: 'example.com', hostOnly: false }), page)
        .domain
    ).toBeUndefined()
  })

  it('leaves a session cookie without an expiry', () => {
    const c = toElectronCookie(cookie({ session: true, expirationDate: undefined }), page)
    expect(c.expirationDate).toBeUndefined()
  })
})
