import { mkdtemp, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BookmarkService } from './BookmarkService'
import { TrashService } from './TrashService'
import { VaultService } from './VaultService'

let root: string
let vault: VaultService
let bookmarks: BookmarkService
let trash: TrashService

const stored = async (): Promise<string[]> =>
  (
    JSON.parse(await readFile(join(root, '.central-brain', 'bookmarks.json'), 'utf8')) as {
      ids: string[]
    }
  ).ids

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cb-bookmarks-'))
  vault = new VaultService(root)
  await vault.init()
  bookmarks = new BookmarkService(vault)
  trash = new TrashService(vault)
})
afterEach(() => rm(root, { recursive: true, force: true }))

describe('BookmarkService', () => {
  it('starts empty', async () => {
    expect(await bookmarks.list()).toEqual([])
  })

  it('keeps notes and diagrams in the order given', async () => {
    const a = await vault.createItem('note')
    const d = await vault.createItem('diagram')
    const b = await vault.createItem('note')
    expect(await bookmarks.set([b, d, a])).toEqual([b, d, a])
    expect(await bookmarks.list()).toEqual([b, d, a])
    // a new service reads the same file, as after a restart
    expect(await new BookmarkService(vault).list()).toEqual([b, d, a])
  })

  it('drops unknown ids and repeats', async () => {
    const a = await vault.createItem('note')
    expect(await bookmarks.set([a, 'nope', a])).toEqual([a])
    expect(await stored()).toEqual([a])
  })

  it('hides a trashed item and brings the bookmark back on restore', async () => {
    const a = await vault.createItem('note')
    const b = await vault.createItem('note')
    await bookmarks.set([a, b])
    await trash.trash(a)
    expect(await bookmarks.list()).toEqual([b])
    await bookmarks.set([b]) // saving while a is trashed must not forget it
    expect(await stored()).toEqual([b, a])
    await trash.restore(a)
    expect(await bookmarks.list()).toEqual([b, a])
  })

  it('hides the bookmarked children of a trashed note too', async () => {
    const parent = await vault.createItem('note')
    const child = await vault.createItem('note', parent)
    await bookmarks.set([child])
    await trash.trash(parent)
    expect(await bookmarks.list()).toEqual([])
  })

  it('forgets a purged item the next time the list is saved', async () => {
    const a = await vault.createItem('note')
    const b = await vault.createItem('note')
    await bookmarks.set([a, b])
    await trash.trash(a)
    await trash.purge(a)
    expect(await bookmarks.list()).toEqual([b])
    await bookmarks.set([b])
    expect(await stored()).toEqual([b])
  })

  it('reads a damaged file as an empty list', async () => {
    await writeFile(join(root, '.central-brain', 'bookmarks.json'), '{not json')
    expect(await bookmarks.list()).toEqual([])
    await writeFile(join(root, '.central-brain', 'bookmarks.json'), '{"ids":"nope"}')
    expect(await bookmarks.list()).toEqual([])
  })
})
