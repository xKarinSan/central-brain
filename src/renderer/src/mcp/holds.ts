/**
 * Keeps open notes out of the way while an MCP tool writes them (plan 13). An open note registers
 * here; a hold saves its unsaved typing and locks it, and the release unlocks it and, after a
 * change, has it read the file again.
 */
export interface NoteHolder {
  /** Saves what is unsaved. Resolves false when that failed. */
  flush(): Promise<boolean>
  setLocked(locked: boolean): void
}

const holders = new Map<string, NoteHolder>()
const held = new Set<string>()
const reloaders = new Map<string, () => void>()

export function registerNote(id: string, holder: NoteHolder): () => void {
  holders.set(id, holder)
  if (held.has(id)) holder.setLocked(true)
  return () => {
    if (holders.get(id) === holder) holders.delete(id)
  }
}

export function onNoteChanged(id: string, reload: () => void): () => void {
  reloaders.set(id, reload)
  return () => {
    if (reloaders.get(id) === reload) reloaders.delete(id)
  }
}

export async function holdNotes(ids: string[]): Promise<boolean> {
  const results = await Promise.all(
    ids.map((id) => {
      held.add(id)
      const holder = holders.get(id)
      holder?.setLocked(true)
      return holder ? holder.flush() : true
    })
  )
  return results.every(Boolean)
}

export function releaseNotes(ids: string[], changed: boolean): void {
  for (const id of ids) {
    held.delete(id)
    holders.get(id)?.setLocked(false)
    if (changed) reloaders.get(id)?.()
  }
}
