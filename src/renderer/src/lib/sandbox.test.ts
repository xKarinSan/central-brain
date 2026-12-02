import { describe, expect, it } from 'vitest'
import { browserName, feedbackUrl, pageKind } from './sandbox'

describe('browserName', () => {
  it('names the common browsers, Edge and Opera before Chrome', () => {
    expect(
      browserName(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'
      )
    ).toBe('Edge 131')
    expect(
      browserName(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
      )
    ).toBe('Chrome 131')
    expect(
      browserName(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'
      )
    ).toBe('Firefox 133')
    expect(
      browserName(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15'
      )
    ).toBe('Safari 17')
    expect(browserName('curl/8')).toBe('Unknown browser')
  })
})

describe('pageKind', () => {
  it('gives the kind of page and never an id', () => {
    expect(pageKind('/')).toBe('home')
    expect(pageKind('/note/abc-123')).toBe('note')
    expect(pageKind('/diagram/abc-123')).toBe('diagram')
    expect(pageKind('/project/abc-123')).toBe('project')
    expect(pageKind('/archived')).toBe('archived')
    expect(pageKind('/print/abc')).toBe('home')
  })
})

describe('feedbackUrl', () => {
  it('opens the sandbox issue form with only version, browser and page kind', () => {
    const url = new URL(
      feedbackUrl({ version: '1.0.0', commit: 'abc1234', browser: 'Firefox 133', page: 'note' })
    )
    expect(url.origin + url.pathname).toBe('https://github.com/xKarinSan/central-brain/issues/new')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      template: 'sandbox-feedback.yml',
      labels: 'sandbox-feedback',
      version: '1.0.0 (abc1234)',
      browser: 'Firefox 133',
      page: 'note'
    })
  })
})
