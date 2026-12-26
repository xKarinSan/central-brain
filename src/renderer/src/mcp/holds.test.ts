import { describe, expect, it, vi } from 'vitest'
import { holdNotes, onNoteChanged, registerNote, releaseNotes, type NoteHolder } from './holds'

const holder = (ok = true): NoteHolder => ({
  flush: vi.fn(async () => ok),
  setLocked: vi.fn<NoteHolder['setLocked']>()
})

describe('note holds', () => {
  it('saves and locks an open note, then unlocks and reloads it after a change', async () => {
    const note = holder()
    const reload = vi.fn()
    const offs = [registerNote('a', note), onNoteChanged('a', reload)]
    expect(await holdNotes(['a', 'not-open'])).toBe(true)
    expect(note.flush).toHaveBeenCalled()
    expect(note.setLocked).toHaveBeenLastCalledWith(true)
    releaseNotes(['a', 'not-open'], true)
    expect(note.setLocked).toHaveBeenLastCalledWith(false)
    expect(reload).toHaveBeenCalledTimes(1)
    offs.forEach((off) => off())
  })

  it('reports a failed save and does not reload when nothing changed', async () => {
    const reload = vi.fn()
    const offs = [registerNote('b', holder(false)), onNoteChanged('b', reload)]
    expect(await holdNotes(['b'])).toBe(false)
    releaseNotes(['b'], false)
    expect(reload).not.toHaveBeenCalled()
    offs.forEach((off) => off())
  })

  it('locks a note that opens while it is held', async () => {
    await holdNotes(['c'])
    const note = holder()
    const off = registerNote('c', note)
    expect(note.setLocked).toHaveBeenCalledWith(true)
    releaseNotes(['c'], false)
    off()
  })
})
