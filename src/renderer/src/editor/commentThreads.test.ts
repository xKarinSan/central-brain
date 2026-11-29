import { describe, expect, it } from 'vitest'
import type { CommentThread } from '@shared/api'
import {
  addComment,
  createThread,
  editComment,
  openCount,
  removeComment,
  removeThread,
  setThreadResolved
} from './commentThreads'

const anchor = { quote: 'hello', prefix: '', suffix: '' }
const make = (id = 't1'): CommentThread =>
  createThread({ thread: id, comment: `${id}-c1` }, anchor, '  First  ', '2026-01-01T00:00:00.000Z')

describe('createThread', () => {
  it('starts open with one trimmed comment', () => {
    expect(make()).toEqual({
      id: 't1',
      anchor,
      resolved: false,
      comments: [{ id: 't1-c1', body: 'First', createdAt: '2026-01-01T00:00:00.000Z' }]
    })
  })
})

describe('addComment', () => {
  it('adds a reply at the end', () => {
    const before = [make()]
    const after = addComment(before, 't1', { id: 'c2', body: ' Reply ', createdAt: 'now' })
    expect(after[0].comments.map((c) => c.body)).toEqual(['First', 'Reply'])
    expect(before[0].comments).toHaveLength(1) // the old list is not changed
  })

  it('ignores an empty reply and an unknown thread', () => {
    const before = [make()]
    expect(addComment(before, 't1', { id: 'c2', body: '   ', createdAt: 'now' })).toBe(before)
    expect(addComment(before, 'nope', { id: 'c2', body: 'x', createdAt: 'now' })).toBe(before)
  })
})

describe('editComment', () => {
  it('changes the text and stamps editedAt', () => {
    const after = editComment([make()], 't1', 't1-c1', ' New ', 'later')
    expect(after[0].comments[0]).toMatchObject({ body: 'New', editedAt: 'later' })
  })

  it('changes nothing for an empty or identical text or an unknown comment', () => {
    const before = [make()]
    expect(editComment(before, 't1', 't1-c1', '  ', 'later')).toBe(before)
    expect(editComment(before, 't1', 't1-c1', 'First', 'later')).toBe(before)
    expect(editComment(before, 't1', 'nope', 'x', 'later')).toBe(before)
  })
})

describe('removeComment', () => {
  it('removes one comment of several', () => {
    const two = addComment([make()], 't1', { id: 'c2', body: 'Reply', createdAt: 'now' })
    expect(removeComment(two, 't1', 't1-c1')[0].comments.map((c) => c.id)).toEqual(['c2'])
  })

  it('removes the thread with its last comment', () => {
    expect(removeComment([make(), make('t2')], 't1', 't1-c1').map((t) => t.id)).toEqual(['t2'])
  })

  it('changes nothing for an unknown comment', () => {
    const before = [make()]
    expect(removeComment(before, 't1', 'nope')).toBe(before)
  })
})

describe('resolve, remove thread and count', () => {
  it('resolves and reopens', () => {
    const resolved = setThreadResolved([make(), make('t2')], 't1', true)
    expect(resolved.map((t) => t.resolved)).toEqual([true, false])
    expect(openCount(resolved)).toBe(1)
    expect(setThreadResolved(resolved, 't1', false)[0].resolved).toBe(false)
  })

  it('changes nothing when the state is already the one asked for', () => {
    const before = [make()]
    expect(setThreadResolved(before, 't1', false)).toBe(before)
    expect(setThreadResolved(before, 'nope', true)).toBe(before)
  })

  it('removes a thread', () => {
    expect(removeThread([make(), make('t2')], 't1').map((t) => t.id)).toEqual(['t2'])
    const before = [make()]
    expect(removeThread(before, 'nope')).toBe(before)
  })
})
