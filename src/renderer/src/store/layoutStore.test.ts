import { describe, expect, it } from 'vitest'
import { isSidebarShortcut, loadSidebarOpen, saveSidebarOpen } from './layoutStore'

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
