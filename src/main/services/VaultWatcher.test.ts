import { access, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { serializeNote } from './frontmatter'
import { TrashService } from './TrashService'
import { VaultService } from './VaultService'
import { createIgnore, isInside, VaultWatcher, type VaultChange } from './VaultWatcher'

let root: string
let vault: VaultService

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cb-watch-'))
  vault = new VaultService(root)
  await vault.init()
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

/** Writes a note the way an outside editor would, bypassing the app. */
async function writeNoteExternally(id: string, title: string, parent?: string): Promise<void> {
  const dir = parent ? join(vault.noteDir(parent), id) : join(root, 'notes', id)
  await mkdir(dir, { recursive: true })
  await writeFile(
    join(dir, 'main.md'),
    serializeNote({ title, deleted: false, lastUpdatedAt: new Date().toISOString() }, 'body')
  )
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

describe('createIgnore', () => {
  const ignore = createIgnore(join('C:', 'vault'))
  it('ignores the index folder, image folders and temp files', () => {
    expect(ignore(join('C:', 'vault', '.central-brain', 'index.json'))).toBe(true)
    expect(ignore(join('C:', 'vault', 'notes', 'a', 'files', 'x.png'))).toBe(true)
    expect(ignore(join('C:', 'vault', 'notes', 'a', 'main.md.123.456.tmp'))).toBe(true)
  })
  it('watches notes and diagrams', () => {
    expect(ignore(join('C:', 'vault', 'notes', 'a', 'main.md'))).toBe(false)
    expect(ignore(join('C:', 'vault', 'diagrams', 'd', 'metadata.json'))).toBe(false)
    expect(ignore(join('C:', 'vault'))).toBe(false)
  })
  it('does not treat a vault located under a folder named "files" as ignored', () => {
    const inFiles = createIgnore(join('C:', 'files', 'vault'))
    expect(inFiles(join('C:', 'files', 'vault', 'notes', 'a', 'main.md'))).toBe(false)
  })
})

describe('isInside', () => {
  const vaultRoot = join('C:', 'vault')
  it('accepts the vault folder and its contents', () => {
    expect(isInside(vaultRoot, vaultRoot)).toBe(true)
    expect(isInside(vaultRoot, join(vaultRoot, 'notes', 'a'))).toBe(true)
  })
  it('rejects siblings and parents of the vault', () => {
    expect(isInside(vaultRoot, join('C:', 'vault2', 'x'))).toBe(false)
    expect(isInside(vaultRoot, join('C:', 'other'))).toBe(false)
    expect(isInside(vaultRoot, 'C:')).toBe(false)
  })
})

describe('VaultService.refresh', () => {
  it('reports unchanged and leaves index.json alone when nothing changed', async () => {
    await vault.createItem('note')
    const file = join(root, '.central-brain', 'index.json')
    const before = await stat(file)
    expect(await vault.refresh()).toBe('unchanged')
    expect((await stat(file)).mtimeMs).toBe(before.mtimeMs)
  })

  it('treats the app’s own create, trash and restore as unchanged', async () => {
    const trash = new TrashService(vault)
    const a = await vault.createItem('note')
    const b = await vault.createItem('note', a)
    await vault.createItem('diagram')
    expect(await vault.refresh()).toBe('unchanged')
    await trash.trash(a)
    expect(await vault.refresh()).toBe('unchanged')
    await trash.restore(b)
    expect(await vault.refresh()).toBe('unchanged')
  })

  it('picks up an external edit, addition and removal, and saves the index', async () => {
    const a = await vault.createItem('note')
    await writeNoteExternally(a, 'Renamed outside')
    await writeNoteExternally('new1', 'Brand new')
    expect(await vault.refresh()).toBe('changed')
    expect(vault.getIndex()[a].title).toBe('Renamed outside')
    expect(vault.getIndex().new1.title).toBe('Brand new')
    expect(
      JSON.parse(await readFile(join(root, '.central-brain', 'index.json'), 'utf8'))
    ).toHaveProperty('new1')

    await rm(join(root, 'notes', 'new1'), { recursive: true })
    expect(await vault.refresh()).toBe('changed')
    expect(vault.getIndex().new1).toBeUndefined()
  })

  it('picks up a note marked deleted by editing its frontmatter', async () => {
    const a = await vault.createItem('note')
    await writeFile(
      vault.notePath(a),
      serializeNote({ title: 'untitled', deleted: true, deletedAt: '2026-11-28T00:00:00Z' }, '')
    )
    expect(await vault.refresh()).toBe('changed')
    expect(vault.getTree().notes).toEqual([])
    expect(vault.getTree().archivedCount).toBe(1)
  })

  it('reports unavailable and does not recreate a deleted vault folder', async () => {
    await vault.createItem('note')
    await rm(root, { recursive: true, force: true })
    expect(await vault.refresh()).toBe('unavailable')
    await expect(access(root)).rejects.toThrow()
  })

  it('waits for an in-flight create instead of overwriting it', async () => {
    const [id, result] = await Promise.all([vault.createItem('note'), vault.refresh()])
    expect(['changed', 'unchanged']).toContain(result)
    expect(vault.getIndex()[id]).toBeDefined()
    expect(await vault.refresh()).toBe('unchanged')
  })
})

describe('VaultWatcher', () => {
  let watcher: VaultWatcher
  let onChange: ReturnType<typeof vi.fn<(change: VaultChange) => void>>

  beforeEach(async () => {
    onChange = vi.fn<(change: VaultChange) => void>()
    watcher = new VaultWatcher(vault, onChange, { debounceMs: 50 })
    await watcher.start()
  })
  afterEach(async () => {
    await watcher.stop()
  })

  it('reports a note created outside the app', async () => {
    await writeNoteExternally('ext1', 'From outside')
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith('changed'), { timeout: 5000 })
    expect(vault.getIndex().ext1.title).toBe('From outside')
  })

  it('reports an external frontmatter edit', async () => {
    const id = await vault.createItem('note')
    await sleep(400)
    onChange.mockClear()
    await writeNoteExternally(id, 'Edited in an editor')
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith('changed'), { timeout: 5000 })
    expect(vault.getTree().notes.map((n) => n.title)).toContain('Edited in an editor')
  })

  it('stays quiet for the app’s own writes', async () => {
    const trash = new TrashService(vault)
    const a = await vault.createItem('note')
    await vault.createItem('diagram')
    await trash.trash(a)
    await trash.restore(a)
    await sleep(900)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('ignores changes inside image folders and the index folder', async () => {
    const id = await vault.createItem('note')
    await sleep(400)
    onChange.mockClear()
    await mkdir(join(vault.noteDir(id), 'files'), { recursive: true })
    await writeFile(join(vault.noteDir(id), 'files', 'pic.png'), 'png')
    await writeFile(join(root, '.central-brain', 'scratch.txt'), 'x')
    await sleep(900)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('reports unavailable when the vault folder is deleted', async () => {
    await vault.createItem('note')
    await sleep(400)
    onChange.mockClear()
    await rm(root, { recursive: true, force: true })
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith('unavailable'), { timeout: 5000 })
  })

  it('reports a missing vault folder through the periodic check, with no file events', async () => {
    const gone = new VaultService(join(root, 'does-not-exist'))
    const spy = vi.fn<(change: VaultChange) => void>()
    const checking = new VaultWatcher(gone, spy, { debounceMs: 50, healthMs: 100 })
    await checking.start()
    try {
      await vi.waitFor(() => expect(spy).toHaveBeenCalledWith('unavailable'), { timeout: 3000 })
      const calls = spy.mock.calls.length
      await sleep(400)
      expect(spy.mock.calls.length).toBe(calls) // reported once, not on every tick
    } finally {
      await checking.stop()
    }
  })

  it('stops reporting after stop()', async () => {
    await watcher.stop()
    await writeNoteExternally('late', 'Too late')
    await sleep(700)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('does not postpone the rescan forever while events keep arriving', async () => {
    await watcher.stop()
    const steady = new VaultWatcher(vault, onChange, { debounceMs: 600, maxWaitMs: 900 })
    await steady.start()
    let writing = true
    const writer = (async () => {
      for (let i = 0; writing && i < 60; i++) {
        await writeNoteExternally(`n${i}`, `Note ${i}`)
        await sleep(100)
      }
    })()
    try {
      // Events arrive every 100 ms, so a plain 600 ms debounce would never fire before writing stops.
      await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith('changed'), { timeout: 3000 })
      expect(writing).toBe(true)
    } finally {
      writing = false
      await writer
      await steady.stop()
    }
  })
})
