import { access, mkdtemp, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { CommentThread, NoteComments } from '../../shared/api'
import { COMMENT_LIMITS, normalizeComments } from './comments'
import { NoteService } from './NoteService'
import { TrashService } from './TrashService'
import { VaultService } from './VaultService'

const thread = (over: Partial<CommentThread> = {}): CommentThread => ({
  id: 't1',
  anchor: { quote: 'hello', prefix: 'say ', suffix: ' world' },
  resolved: false,
  comments: [{ id: 'c1', body: 'Nice', createdAt: '2026-01-29T10:00:00.000Z' }],
  ...over
})
const data = (...threads: CommentThread[]): NoteComments => ({ threads })

describe('normalizeComments', () => {
  it('accepts a well formed file', () => {
    const value = data(
      thread(),
      thread({
        id: 't2',
        resolved: true,
        comments: [
          { id: 'c2', body: 'a', createdAt: 'x' },
          { id: 'c3', body: 'b', createdAt: 'y', editedAt: 'z' }
        ]
      })
    )
    expect(normalizeComments(value, true)).toEqual(value)
  })

  it('refuses bad data when strict', () => {
    const bad: unknown[] = [
      null,
      [],
      { threads: 'no' },
      data(thread({ comments: [] })),
      data(thread({ anchor: { quote: '', prefix: '', suffix: '' } })),
      data(thread({ comments: [{ id: 'c', body: '   ', createdAt: 'x' }] })),
      data(thread({ resolved: 'yes' as never })),
      data(thread(), thread()), // the same id twice
      data(thread({ id: '' })),
      data(
        thread({
          comments: [{ id: 'c', body: 'x'.repeat(COMMENT_LIMITS.body + 1), createdAt: 'x' }]
        })
      )
    ]
    for (const value of bad) expect(() => normalizeComments(value, true)).toThrow()
  })

  it('skips a damaged thread but keeps the rest when not strict', () => {
    const value = { threads: [thread({ id: 'ok' }), { id: 'broken' }, thread({ id: 'ok2' })] }
    expect(normalizeComments(value, false).threads.map((t) => t.id)).toEqual(['ok', 'ok2'])
    expect(normalizeComments('nonsense', false)).toEqual({ threads: [] })
  })

  it('drops unknown fields', () => {
    const value = { threads: [{ ...thread(), extra: 1 }], other: true }
    expect(normalizeComments(value, true)).toEqual(data(thread()))
  })
})

describe('NoteService comments', () => {
  let root: string
  let vault: VaultService
  let notes: NoteService

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'cb-comments-'))
    vault = new VaultService(root)
    await vault.init()
    notes = new NoteService(vault)
  })
  afterEach(() => rm(root, { recursive: true, force: true }))

  const file = (id: string): string => join(vault.noteDir(id), 'comments.json')

  it('has none for a new note', async () => {
    const id = await vault.createItem('note')
    expect(await notes.readComments(id)).toEqual({ threads: [] })
  })

  it('saves and reads comments, beside main.md', async () => {
    const id = await vault.createItem('note')
    await notes.saveComments(id, data(thread()))
    expect(await notes.readComments(id)).toEqual(data(thread()))
    expect(JSON.parse(await readFile(file(id), 'utf8'))).toEqual(data(thread()))
  })

  it('leaves the Markdown alone', async () => {
    const id = await vault.createItem('note')
    await notes.save(id, 'say hello world')
    const before = await readFile(vault.notePath(id), 'utf8')
    await notes.saveComments(id, data(thread()))
    expect(await readFile(vault.notePath(id), 'utf8')).toBe(before)
  })

  it('removes the file when the last thread goes', async () => {
    const id = await vault.createItem('note')
    await notes.saveComments(id, data(thread()))
    await notes.saveComments(id, data())
    await expect(access(file(id))).rejects.toThrow()
    expect(await notes.readComments(id)).toEqual({ threads: [] })
  })

  it('refuses invalid data and unknown notes', async () => {
    const id = await vault.createItem('note')
    await expect(notes.saveComments(id, { threads: [{ id: 'x' }] })).rejects.toThrow()
    await expect(notes.saveComments('nope', data())).rejects.toThrow('Unknown note')
    await expect(notes.readComments('nope')).rejects.toThrow('Unknown note')
  })

  it('reads a damaged file as no comments', async () => {
    const id = await vault.createItem('note')
    await writeFile(file(id), '{not json')
    expect(await notes.readComments(id)).toEqual({ threads: [] })
  })

  it('is removed with the note when it is purged', async () => {
    const id = await vault.createItem('note')
    await notes.saveComments(id, data(thread()))
    const trash = new TrashService(vault)
    await trash.trash(id)
    await trash.purge(id)
    await expect(access(file(id))).rejects.toThrow()
  })
})
