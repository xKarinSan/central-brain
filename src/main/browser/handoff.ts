import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { CookiesSetDetails } from 'electron'

/**
 * Signing in to a site through the user's own Chrome (plan 11). Google refuses to sign in inside an
 * embedded browser, so the user signs in in Chrome and a small extension hands that site's cookies
 * to the app. Everything here is pure, so the rules can be tested without Electron or a socket.
 */

/** Crockford base32: no I, L, O or U, so a code typed by hand is hard to get wrong. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const CODE_LENGTH = 8

export const HANDOFF_TTL_MS = 5 * 60 * 1000
export const HANDOFF_MAX_ATTEMPTS = 5
export const MAX_COOKIES = 200
const MAX_FIELD = 4200

/** A one-time code of 8 characters. 256 is a multiple of 32, so masking a byte has no bias. */
export function createCode(): string {
  const bytes = randomBytes(CODE_LENGTH)
  let code = ''
  for (const b of bytes) code += ALPHABET[b & 31]
  return code
}

/** What the user reads and types: the port and the code, e.g. `51234-ABCD-EFGH`. */
export function formatPairing(port: number, code: string): string {
  return `${port}-${code.slice(0, 4)}-${code.slice(4)}`
}

/** A code as typed: any case, with or without dashes and spaces. */
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '')
}

export type CodeCheck = 'ok' | 'wrong' | 'expired' | 'locked' | 'used'

/** One pairing code: it works once, for a few minutes, and only a few wrong guesses are allowed. */
export class HandoffSession {
  private attempts = 0
  private used = false
  private readonly expiresAt: number

  constructor(
    private readonly code: string,
    ttlMs = HANDOFF_TTL_MS,
    private readonly maxAttempts = HANDOFF_MAX_ATTEMPTS,
    private readonly now: () => number = Date.now
  ) {
    this.expiresAt = this.now() + ttlMs
  }

  get expiry(): number {
    return this.expiresAt
  }

  check(input: string): CodeCheck {
    if (this.used) return 'used'
    if (this.now() >= this.expiresAt) return 'expired'
    if (this.attempts >= this.maxAttempts) return 'locked'
    const a = Buffer.from(normalizeCode(input))
    const b = Buffer.from(this.code)
    if (a.length === b.length && timingSafeEqual(a, b)) {
      this.used = true
      return 'ok'
    }
    this.attempts += 1
    return this.attempts >= this.maxAttempts ? 'locked' : 'wrong'
  }
}

/** A cookie as Chrome's `chrome.cookies` API reports it. */
export interface HandoffCookie {
  name: string
  value: string
  domain: string
  hostOnly: boolean
  path: string
  secure: boolean
  httpOnly: boolean
  sameSite: 'no_restriction' | 'lax' | 'strict' | 'unspecified'
  session: boolean
  expirationDate?: number
}

export interface HandoffBody {
  code: string
  url: string
  cookies: HandoffCookie[]
  /** Names (never values) of the cookies that were sent but not kept, for the user to see. */
  dropped: string[]
}

/** A request that cannot be accepted; `code` is what the extension shows the user. */
export class HandoffError extends Error {
  constructor(
    readonly code: 'invalid' | 'wrong-site',
    message: string
  ) {
    super(message)
  }
}

/** The domain a cookie is for, without its leading dot, in lower case. */
function cookieDomain(domain: string): string {
  return domain.replace(/^\./, '').toLowerCase()
}

/**
 * True when the cookie would be sent to `host`: a host-only cookie only to exactly that host, any
 * other cookie to its domain and subdomains. A bare top-level domain (no dot) never matches.
 */
export function cookieMatchesHost(cookie: HandoffCookie, host: string): boolean {
  const domain = cookieDomain(cookie.domain)
  if (domain === host) return true
  if (cookie.hostOnly) return false
  return domain.includes('.') && host.endsWith(`.${domain}`)
}

const SAME_SITE = new Set(['no_restriction', 'lax', 'strict', 'unspecified'])
const str = (v: unknown, max = MAX_FIELD): v is string => typeof v === 'string' && v.length <= max

function checkCookie(value: unknown): HandoffCookie | null {
  if (typeof value !== 'object' || value === null) return null
  const c = value as Record<string, unknown>
  if (!str(c.name) || c.name === '' || !str(c.value) || !str(c.domain) || c.domain === '')
    return null
  if (!str(c.path, 1024) || !c.path.startsWith('/')) return null
  const sameSite =
    typeof c.sameSite === 'string' && SAME_SITE.has(c.sameSite) ? c.sameSite : 'unspecified'
  const session = c.session === true
  const expiry = c.expirationDate
  if (!session && (typeof expiry !== 'number' || !Number.isFinite(expiry))) return null
  return {
    name: c.name,
    value: c.value,
    domain: c.domain,
    hostOnly: c.hostOnly === true,
    path: c.path,
    secure: c.secure === true,
    httpOnly: c.httpOnly === true,
    sameSite: sameSite as HandoffCookie['sameSite'],
    session,
    ...(session ? {} : { expirationDate: expiry as number })
  }
}

/**
 * The body an extension sent, checked (it is not trusted). Throws a HandoffError when it is not
 * well formed or is for another site than the tab's. Cookies for other domains are dropped, so a
 * site's login never carries, say, the user's Google cookies into the app.
 */
export function checkHandoffBody(body: unknown, expectedHost: string): HandoffBody {
  if (typeof body !== 'object' || body === null)
    throw new HandoffError('invalid', 'Unreadable request')
  const b = body as Record<string, unknown>
  if (!str(b.code, 64) || !str(b.url, 2048) || !Array.isArray(b.cookies))
    throw new HandoffError('invalid', 'Unreadable request')
  let url: URL
  try {
    url = new URL(b.url)
  } catch {
    throw new HandoffError('invalid', 'Unreadable address')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    throw new HandoffError('invalid', 'Unreadable address')
  const host = expectedHost.toLowerCase()
  if (url.hostname.toLowerCase() !== host)
    throw new HandoffError('wrong-site', `That login is for ${url.hostname}, not ${host}`)
  const cookies: HandoffCookie[] = []
  const dropped: string[] = []
  const nameOf = (raw: unknown): string => {
    const name = (raw as { name?: unknown } | null)?.name
    return typeof name === 'string' ? name.slice(0, 60) : '?'
  }
  for (const raw of b.cookies.slice(0, MAX_COOKIES)) {
    const cookie = checkCookie(raw)
    if (cookie && cookieMatchesHost(cookie, host)) cookies.push(cookie)
    else if (dropped.length < 30) dropped.push(nameOf(raw))
  }
  return { code: b.code, url: url.href, cookies, dropped }
}

/** A cookie in the form Electron's `session.cookies.set` takes. `pageUrl` is the page it belongs to. */
export function toElectronCookie(cookie: HandoffCookie, pageUrl: string): CookiesSetDetails {
  const details: CookiesSetDetails = {
    url: `${new URL(pageUrl).origin}/`,
    name: cookie.name,
    value: cookie.value,
    path: cookie.path,
    secure: cookie.secure,
    httpOnly: cookie.httpOnly,
    sameSite: cookie.sameSite
  }
  // A host-only cookie (and any `__Host-` one) has no domain, or it would also reach subdomains.
  if (!cookie.hostOnly && !cookie.name.startsWith('__Host-'))
    details.domain = `.${cookieDomain(cookie.domain)}`
  if (!cookie.session && cookie.expirationDate !== undefined)
    details.expirationDate = cookie.expirationDate
  return details
}
