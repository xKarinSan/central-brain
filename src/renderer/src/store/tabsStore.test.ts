import { describe, expect, it } from 'vitest'
import type { VaultTree } from '@shared/api'
import {
  activateTab,
  activeTab,
  closeTab,
  closeTabsFor,
  cycleTab,
  initialTabs,
  loadTabs,
  moveTab,
  openTab,
  parseTabPath,
  saveTabs,
  setActivePath,
  tabAt,
  tabShortcut,
  tabTitle,
  type TabsState
} from './tabsStore'

/** Tabs with the given paths; ids are the paths' last segment (`a`, `b`, ...); `active` is an id. */
function tabsOf(paths: string[], active: string): TabsState {
  return {
    tabs: paths.map((path) => ({ id: path.split('/').pop() || 'home', path })),
    activeId: active
  }
}

const ids = (s: TabsState): string[] => s.tabs.map((t) => t.id)

describe('opening and closing', () => {
  it('starts with one Home tab', () => {
    const s = initialTabs()
    expect(s.tabs).toHaveLength(1)
    expect(s.tabs[0].path).toBe('/')
    expect(s.activeId).toBe(s.tabs[0].id)
  })

  it('opens a tab right of the active one and makes it active', () => {
    const s = openTab(tabsOf(['/note/a', '/note/b', '/note/c'], 'a'), '/note/x', 'x')
    expect(ids(s)).toEqual(['a', 'x', 'b', 'c'])
    expect(s.activeId).toBe('x')
  })

  it('closing the active tab shows the one to its right', () => {
    const s = closeTab(tabsOf(['/note/a', '/note/b', '/note/c'], 'b'), 'b')
    expect(ids(s)).toEqual(['a', 'c'])
    expect(s.activeId).toBe('c')
  })

  it('closing the last tab shows the one to its left', () => {
    const s = closeTab(tabsOf(['/note/a', '/note/b'], 'b'), 'b')
    expect(s.activeId).toBe('a')
  })

  it('closing another tab keeps the active one', () => {
    const s = closeTab(tabsOf(['/note/a', '/note/b', '/note/c'], 'a'), 'c')
    expect(ids(s)).toEqual(['a', 'b'])
    expect(s.activeId).toBe('a')
  })

  it('closing the only tab leaves a Home tab', () => {
    const s = closeTab(tabsOf(['/note/a'], 'a'), 'a')
    expect(s.tabs).toHaveLength(1)
    expect(activeTab(s).path).toBe('/')
  })

  it('ignores an unknown id', () => {
    const before = tabsOf(['/note/a'], 'a')
    expect(closeTab(before, 'zzz')).toBe(before)
    expect(activateTab(before, 'zzz')).toBe(before)
  })
})

describe('the active tab', () => {
  it('replaces the route of the active tab only', () => {
    const s = setActivePath(tabsOf(['/note/a', '/note/b'], 'b'), '/diagram/d')
    expect(s.tabs.map((t) => t.path)).toEqual(['/note/a', '/diagram/d'])
  })

  it('is unchanged (same object) when the route is the same', () => {
    const before = tabsOf(['/note/a'], 'a')
    expect(setActivePath(before, '/note/a')).toBe(before)
  })
})

describe('moving between tabs', () => {
  const s = tabsOf(['/note/a', '/note/b', '/note/c'], 'a')

  it('cycles forward and back, wrapping', () => {
    expect(cycleTab(s, 1).activeId).toBe('b')
    expect(cycleTab(s, -1).activeId).toBe('c')
    expect(cycleTab({ ...s, activeId: 'c' }, 1).activeId).toBe('a')
  })

  it('jumps by number, and 9 is the last tab', () => {
    expect(tabAt(s, 0)?.id).toBe('a')
    expect(tabAt(s, 1)?.id).toBe('b')
    expect(tabAt(s, 5)).toBeNull()
    expect(tabAt(s, 8)?.id).toBe('c')
  })

  it('reorders', () => {
    expect(ids(moveTab(s, 0, 2))).toEqual(['b', 'c', 'a'])
    expect(ids(moveTab(s, 2, 0))).toEqual(['c', 'a', 'b'])
    expect(moveTab(s, 1, 1)).toBe(s)
    expect(moveTab(s, 0, 9)).toBe(s)
  })
})

describe('closeTabsFor', () => {
  it('closes the other tabs that show the route, not the active one', () => {
    const s = closeTabsFor(
      {
        tabs: [
          { id: '1', path: '/note/a' },
          { id: '2', path: '/note/b' },
          { id: '3', path: '/note/a' }
        ],
        activeId: '1'
      },
      '/note/a'
    )
    expect(ids(s)).toEqual(['1', '2'])
    expect(s.activeId).toBe('1')
  })

  it('is unchanged when nothing matches', () => {
    const s = tabsOf(['/note/a'], 'a')
    expect(closeTabsFor(s, '/note/zzz')).toBe(s)
  })
})

describe('tabShortcut', () => {
  type Mods = Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>>
  const key = (k: string, mods: Mods): Parameters<typeof tabShortcut>[0] => ({
    key: k,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...mods
  })

  it('knows new and close, with Ctrl or Cmd', () => {
    expect(tabShortcut(key('t', { ctrlKey: true }))).toBe('new')
    expect(tabShortcut(key('w', { metaKey: true }))).toBe('close')
    expect(tabShortcut(key('W', { ctrlKey: true }))).toBe('close')
  })

  it('knows next and previous', () => {
    expect(tabShortcut(key('Tab', { ctrlKey: true }))).toBe('next')
    expect(tabShortcut(key('Tab', { ctrlKey: true, shiftKey: true }))).toBe('prev')
    expect(tabShortcut(key('PageDown', { ctrlKey: true }))).toBe('next')
    expect(tabShortcut(key('PageUp', { ctrlKey: true }))).toBe('prev')
  })

  it('knows Ctrl+1 to 9', () => {
    expect(tabShortcut(key('1', { ctrlKey: true }))).toEqual({ index: 0 })
    expect(tabShortcut(key('9', { metaKey: true }))).toEqual({ index: 8 })
    expect(tabShortcut(key('0', { ctrlKey: true }))).toBeNull()
  })

  it('leaves other keys alone', () => {
    expect(tabShortcut(key('t', {}))).toBeNull()
    expect(tabShortcut(key('Tab', {}))).toBeNull()
    expect(tabShortcut(key('k', { ctrlKey: true }))).toBeNull()
    // the editor's Ctrl+Shift and Ctrl+Alt keys stay the editor's
    expect(tabShortcut(key('7', { ctrlKey: true, shiftKey: true }))).toBeNull()
    expect(tabShortcut(key('1', { ctrlKey: true, altKey: true }))).toBeNull()
    expect(tabShortcut(key('w', { ctrlKey: true, shiftKey: true }))).toBeNull()
    expect(tabShortcut(key('t', { ctrlKey: true, altKey: true }))).toBeNull()
  })
})

describe('paths and titles', () => {
  it('parses a route', () => {
    expect(parseTabPath('/')).toEqual({ kind: 'home' })
    expect(parseTabPath('/archived')).toEqual({ kind: 'archived' })
    expect(parseTabPath('/note/abc')).toEqual({ kind: 'note', id: 'abc' })
    expect(parseTabPath('/diagram/d1')).toEqual({ kind: 'diagram', id: 'd1' })
    expect(parseTabPath('/project/p1')).toEqual({ kind: 'project', id: 'p1' })
    expect(parseTabPath('/print/abc')).toEqual({ kind: 'other' })
  })

  const tree = {
    notes: [
      {
        id: 'n1',
        title: 'Parent',
        children: [{ id: 'n2', title: '', children: [] }]
      }
    ],
    diagrams: [{ id: 'd1', title: 'Flow', projectId: null }],
    projects: [{ id: 'p1', title: 'Proj', children: [], diagrams: [] }],
    archivedCount: 0
  } as unknown as VaultTree

  it('names a tab from the live tree', () => {
    expect(tabTitle('/', tree)).toBe('Home')
    expect(tabTitle('/archived', tree)).toBe('Archived')
    expect(tabTitle('/note/n1', tree)).toBe('Parent')
    expect(tabTitle('/note/n2', tree)).toBe('Untitled')
    expect(tabTitle('/diagram/d1', tree)).toBe('Flow')
    expect(tabTitle('/project/p1', tree)).toBe('Proj')
    expect(tabTitle('/note/gone', tree)).toBe('Not found')
  })

  it('has no name yet while the tree is loading', () => {
    expect(tabTitle('/note/n1', null)).toBe('')
    expect(tabTitle('/', null)).toBe('Home')
  })
})

describe('saved tabs', () => {
  const memory = (): Pick<Storage, 'getItem' | 'setItem'> => {
    const data = new Map<string, string>()
    return {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v)
    }
  }

  it('round-trips for the same vault', () => {
    const storage = memory()
    const s = tabsOf(['/note/a', '/diagram/b'], 'b')
    saveTabs('/vault', s, storage)
    expect(loadTabs('/vault', storage)).toEqual(s)
  })

  it('is ignored for another vault', () => {
    const storage = memory()
    saveTabs('/vault', tabsOf(['/note/a'], 'a'), storage)
    expect(loadTabs('/other', storage)).toBeNull()
  })

  it('never keeps print routes', () => {
    const storage = memory()
    saveTabs('/vault', tabsOf(['/note/a', '/print/b'], 'b'), storage)
    const loaded = loadTabs('/vault', storage)
    expect(loaded?.tabs.map((t) => t.path)).toEqual(['/note/a'])
    expect(loaded?.activeId).toBe('a')
  })

  it('is null when there is nothing, or the data is damaged', () => {
    expect(loadTabs('/vault', memory())).toBeNull()
    expect(loadTabs('/vault', { getItem: () => 'not json' })).toBeNull()
    expect(loadTabs('/vault', { getItem: () => '{"vaultPath":"/vault","tabs":[]}' })).toBeNull()
    expect(
      loadTabs('/vault', { getItem: () => '{"vaultPath":"/vault","tabs":[{"id":1}]}' })
    ).toBeNull()
  })
})
