import { describe, expect, it } from 'vitest'
import {
  applyTheme,
  clampSidebarWidth,
  loadSidebarWidth,
  saveSidebarWidth,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  isSidebarShortcut,
  loadSidebarOpen,
  loadTheme,
  saveSidebarOpen,
  saveTheme
} from './layoutStore'

const storageWith = (value: string | null): Pick<Storage, 'getItem'> => ({
  getItem: () => value
})

describe('sidebar state', () => {
  it('is open by default and after any value but "false"', () => {
    expect(loadSidebarOpen(storageWith(null))).toBe(true)
    expect(loadSidebarOpen(storageWith('true'))).toBe(true)
    expect(loadSidebarOpen(storageWith('garbage'))).toBe(true)
  })

  it('is collapsed when it was saved collapsed', () => {
    expect(loadSidebarOpen(storageWith('false'))).toBe(false)
  })

  it('round-trips through storage', () => {
    const data = new Map<string, string>()
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v)
    }
    saveSidebarOpen(false, storage)
    expect(loadSidebarOpen(storage)).toBe(false)
    saveSidebarOpen(true, storage)
    expect(loadSidebarOpen(storage)).toBe(true)
  })

  it('falls back to open, and does not throw, when storage fails', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      }
    }
    expect(loadSidebarOpen(broken)).toBe(true)
    expect(() => saveSidebarOpen(false, broken)).not.toThrow()
  })
})

describe('theme', () => {
  it('is dark by default and for anything but "light"', () => {
    expect(loadTheme(storageWith(null))).toBe('dark')
    expect(loadTheme(storageWith('dark'))).toBe('dark')
    expect(loadTheme(storageWith('garbage'))).toBe('dark')
    expect(loadTheme(storageWith('light'))).toBe('light')
  })

  it('round-trips through storage', () => {
    const data = new Map<string, string>()
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v)
    }
    saveTheme('light', storage)
    expect(loadTheme(storage)).toBe('light')
    saveTheme('dark', storage)
    expect(loadTheme(storage)).toBe('dark')
  })

  it('falls back to dark, and does not throw, when storage fails', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      }
    }
    expect(loadTheme(broken)).toBe('dark')
    expect(() => saveTheme('light', broken)).not.toThrow()
  })

  it('marks the page dark, except on the PDF print route', () => {
    const classes = new Set<string>()
    const root = {
      classList: {
        toggle: (name: string, on: boolean) => void (on ? classes.add(name) : classes.delete(name))
      }
    } as unknown as HTMLElement
    applyTheme('dark', false, root)
    expect(classes.has('dark')).toBe(true)
    applyTheme('dark', true, root)
    expect(classes.has('dark')).toBe(false)
    applyTheme('light', false, root)
    expect(classes.has('dark')).toBe(false)
  })

  it('puts white-paper tokens on the PDF print route only', () => {
    const classes = new Set<string>()
    const root = {
      classList: {
        toggle: (name: string, on: boolean) => void (on ? classes.add(name) : classes.delete(name))
      }
    } as unknown as HTMLElement
    applyTheme('dark', true, root)
    expect(classes.has('print')).toBe(true)
    applyTheme('dark', false, root)
    expect(classes.has('print')).toBe(false)
  })
})

describe('isSidebarShortcut', () => {
  const key = (over: Partial<KeyboardEvent>): Parameters<typeof isSidebarShortcut>[0] => ({
    key: '\\',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...over
  })

  it('matches Ctrl+\\ and Cmd+\\ only', () => {
    expect(isSidebarShortcut(key({ ctrlKey: true }))).toBe(true)
    expect(isSidebarShortcut(key({ metaKey: true }))).toBe(true)
    expect(isSidebarShortcut(key({}))).toBe(false)
    expect(isSidebarShortcut(key({ ctrlKey: true, shiftKey: true }))).toBe(false)
    expect(isSidebarShortcut(key({ ctrlKey: true, altKey: true }))).toBe(false)
    expect(isSidebarShortcut(key({ ctrlKey: true, key: '/' }))).toBe(false)
  })
})

describe('sidebar width', () => {
  it('stays between the minimum and twice the default', () => {
    expect(clampSidebarWidth(10)).toBe(SIDEBAR_MIN_WIDTH)
    expect(clampSidebarWidth(9999)).toBe(SIDEBAR_MAX_WIDTH)
    expect(SIDEBAR_MAX_WIDTH).toBe(SIDEBAR_DEFAULT_WIDTH * 2)
    expect(clampSidebarWidth(333.4)).toBe(333)
  })

  it('never takes more than half the window, but never goes under the minimum', () => {
    expect(clampSidebarWidth(500, 800)).toBe(400)
    expect(clampSidebarWidth(500, 300)).toBe(SIDEBAR_MIN_WIDTH)
  })

  it('falls back to the default for a value that is not a number', () => {
    expect(clampSidebarWidth(NaN)).toBe(SIDEBAR_DEFAULT_WIDTH)
    expect(loadSidebarWidth(storageWith(null))).toBe(SIDEBAR_DEFAULT_WIDTH)
    expect(loadSidebarWidth(storageWith('wide'))).toBe(SIDEBAR_DEFAULT_WIDTH)
  })

  it('loads a saved width within the limits and round-trips through storage', () => {
    expect(loadSidebarWidth(storageWith('9999'))).toBe(SIDEBAR_MAX_WIDTH)
    const data = new Map<string, string>()
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v)
    }
    saveSidebarWidth(345, storage)
    expect(loadSidebarWidth(storage)).toBe(345)
  })
})
