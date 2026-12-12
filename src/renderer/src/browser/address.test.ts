import { describe, expect, it } from 'vitest'
import { normalizeAddress } from './address'

describe('normalizeAddress', () => {
  it('adds https when there is no scheme', () => {
    expect(normalizeAddress('example.com')).toBe('https://example.com/')
    expect(normalizeAddress('  en.wikipedia.org/wiki/Cat ')).toBe(
      'https://en.wikipedia.org/wiki/Cat'
    )
  })

  it('keeps http and https addresses', () => {
    expect(normalizeAddress('http://example.com/a?b=1')).toBe('http://example.com/a?b=1')
    expect(normalizeAddress('https://example.com')).toBe('https://example.com/')
  })

  it('accepts localhost, with a port too', () => {
    expect(normalizeAddress('localhost:3000')).toBe('https://localhost:3000/')
    expect(normalizeAddress('http://127.0.0.1:8080/x')).toBe('http://127.0.0.1:8080/x')
  })

  it('refuses other schemes, passwords, words and empty input', () => {
    expect(normalizeAddress('file:///etc/passwd')).toBeNull()
    expect(normalizeAddress('javascript:alert(1)')).toBeNull()
    expect(normalizeAddress('data:text/html,hi')).toBeNull()
    expect(normalizeAddress('ftp://example.com')).toBeNull()
    expect(normalizeAddress('https://user:pw@example.com')).toBeNull()
    expect(normalizeAddress('hello world')).toBeNull()
    expect(normalizeAddress('cats')).toBeNull()
    expect(normalizeAddress('')).toBeNull()
  })
})
