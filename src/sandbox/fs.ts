/**
 * A small `fs/promises` for the browser. The sandbox build aliases `fs/promises` to this file, so
 * the app's real services (VaultService, NoteService...) run unchanged against it.
 *
 * Files live in a Map in memory and are written through to a backend (IndexedDB in the browser).
 * It implements only the calls and options the services use, and fails the way Node does (the
 * same `code`s), because services branch on `err.code`.
 */
import { createMemoryBackend, type FsBackend, type FsOp, type StoredEntry } from './idb'

const MESSAGES: Record<string, [number, string]> = {
  ENOENT: [-2, 'no such file or directory'],
  EEXIST: [-17, 'file already exists'],
  ENOTDIR: [-20, 'not a directory'],
  EISDIR: [-21, 'illegal operation on a directory'],
  EINVAL: [-22, 'invalid argument'],
  ENOTEMPTY: [-39, 'directory not empty'],
  ERR_FS_EISDIR: [21, 'Path is a directory'],
  ERR_FS_CP_EINVAL: [22, 'Invalid src or dest']
}

export interface FsError extends Error {
  code: string
  errno: number
  syscall: string
  path: string
}

function fail(code: string, syscall: string, path: string): never {
  const [errno, text] = MESSAGES[code]
  const err = new Error(`${code}: ${text}, ${syscall} '${path}'`) as FsError
  err.code = code
  err.errno = errno
  err.syscall = syscall
  err.path = path
  throw err
}

/** Absolute, with no `.`, `..`, repeated or trailing slashes. */
function norm(path: string): string {
  const out: string[] = []
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return '/' + out.join('/')
}

function parentOf(path: string): string {
  const cut = path.lastIndexOf('/')
  return cut <= 0 ? '/' : path.slice(0, cut)
}

/** Temp files made by atomicWrite are never stored: only the rename that follows is. */
const isTransient = (path: string): boolean => path.endsWith('.tmp')

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export const constants = { F_OK: 0, X_OK: 1, W_OK: 2, R_OK: 4 }

type Encoding = 'utf8' | 'utf-8' | { encoding?: string | null } | null | undefined

export interface Stats {
  isFile(): boolean
  isDirectory(): boolean
  isSymbolicLink(): boolean
  size: number
  mtimeMs: number
  mtime: Date
}

export interface Dirent {
  name: string
  parentPath: string
  isFile(): boolean
  isDirectory(): boolean
  isSymbolicLink(): boolean
}

// The return type is inferred: SandboxFs below is defined from it.
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
export function createFs(backend: FsBackend) {
  let entries = new Map<string, StoredEntry>()
  let lastTime = 0
  let chain: Promise<unknown> = Promise.resolve()
  const listeners = new Set<() => void>()

  const resetEntries = (): void => {
    entries = new Map([['/', { kind: 'dir', mtimeMs: Date.now() }]])
  }
  resetEntries()

  /** Strictly increasing, so two saves in one millisecond still look different to a cache. */
  const tick = (): number => (lastTime = Math.max(Date.now(), lastTime + 1))

  /** Writes the changes through to the backend, in order, and tells listeners once they are saved. */
  function persist(ops: FsOp[]): Promise<void> {
    const real = ops.filter((op) => !isTransient(op.path))
    if (real.length === 0) return Promise.resolve()
    const run = chain.then(() => backend.apply(real))
    chain = run.catch(() => undefined)
    return run.then(() => {
      for (const listener of listeners) listener()
    })
  }

  /** Counts changes, so a reload can tell whether this tab wrote while it was reading. */
  let writes = 0

  async function readBackend(): Promise<Map<string, StoredEntry>> {
    const loaded = new Map<string, StoredEntry>([['/', { kind: 'dir', mtimeMs: Date.now() }]])
    for (const [path, entry] of await backend.load()) loaded.set(path, entry)
    return loaded
  }

  const put = (path: string, entry: StoredEntry): FsOp => {
    writes++
    entries.set(path, entry)
    return { type: 'put', path, entry }
  }

  const dirAt = (path: string, syscall: string): void => {
    const entry = entries.get(path)
    if (!entry) fail('ENOENT', syscall, path)
    if (entry.kind !== 'dir') fail('ENOTDIR', syscall, path)
  }

  /** Paths of everything below `path` (not `path` itself). */
  const below = (path: string): string[] => {
    const prefix = path === '/' ? '/' : path + '/'
    return [...entries.keys()].filter((key) => key !== path && key.startsWith(prefix))
  }

  const childNames = (path: string): string[] => {
    const prefix = path === '/' ? '/' : path + '/'
    const names: string[] = []
    for (const key of entries.keys()) {
      if (key === path || !key.startsWith(prefix)) continue
      const rest = key.slice(prefix.length)
      if (!rest.includes('/')) names.push(rest)
    }
    return names.sort()
  }

  const wantsText = (options: Encoding): boolean => {
    const encoding = typeof options === 'string' ? options : options?.encoding
    return encoding === 'utf8' || encoding === 'utf-8'
  }

  const toBytes = (data: string | Uint8Array): Uint8Array =>
    typeof data === 'string' ? encoder.encode(data) : data.slice()

  /** mkdir -p. Returns the ops and the first folder made. */
  function makeDirs(path: string, syscall: string): { ops: FsOp[]; first?: string } {
    const ops: FsOp[] = []
    let first: string | undefined
    let current = ''
    for (const part of path.split('/').filter(Boolean)) {
      current += '/' + part
      const entry = entries.get(current)
      if (entry) {
        if (entry.kind !== 'dir') fail(current === path ? 'EEXIST' : 'ENOTDIR', syscall, path)
        continue
      }
      ops.push(put(current, { kind: 'dir', mtimeMs: tick() }))
      first ??= current
    }
    return { ops, first }
  }

  /** The entries of `from` and everything under it, as they would be at `to`. */
  function subtree(from: string, to: string): [string, StoredEntry][] {
    return [from, ...below(from)].map((key) => [
      to + key.slice(from.length),
      { ...entries.get(key)! }
    ])
  }

  const api = {
    async readFile(path: string, options?: Encoding): Promise<Uint8Array | string> {
      const p = norm(path)
      const entry = entries.get(p)
      if (!entry) fail('ENOENT', 'open', path)
      if (entry.kind === 'dir') fail('EISDIR', 'read', path)
      const data = entry.data ?? new Uint8Array(0)
      return wantsText(options) ? decoder.decode(data) : data
    },

    async writeFile(path: string, data: string | Uint8Array): Promise<void> {
      const p = norm(path)
      dirAt(parentOf(p), 'open')
      if (entries.get(p)?.kind === 'dir') fail('EISDIR', 'open', path)
      await persist([put(p, { kind: 'file', data: toBytes(data), mtimeMs: tick() })])
    },

    async mkdir(path: string, options?: { recursive?: boolean }): Promise<string | undefined> {
      const p = norm(path)
      if (options?.recursive) {
        const { ops, first } = makeDirs(p, 'mkdir')
        await persist(ops)
        return first
      }
      if (entries.has(p)) fail('EEXIST', 'mkdir', path)
      dirAt(parentOf(p), 'mkdir')
      await persist([put(p, { kind: 'dir', mtimeMs: tick() })])
      return undefined
    },

    async readdir(
      path: string,
      options?: { withFileTypes?: boolean }
    ): Promise<string[] | Dirent[]> {
      const p = norm(path)
      dirAt(p, 'scandir')
      const names = childNames(p)
      if (!options?.withFileTypes) return names
      return names.map((name) => {
        const kind = entries.get(p === '/' ? `/${name}` : `${p}/${name}`)!.kind
        return {
          name,
          parentPath: p,
          isFile: () => kind === 'file',
          isDirectory: () => kind === 'dir',
          isSymbolicLink: () => false
        }
      })
    },

    async stat(path: string): Promise<Stats> {
      const entry = entries.get(norm(path))
      if (!entry) fail('ENOENT', 'stat', path)
      return {
        isFile: () => entry.kind === 'file',
        isDirectory: () => entry.kind === 'dir',
        isSymbolicLink: () => false,
        size: entry.data?.byteLength ?? 0,
        mtimeMs: entry.mtimeMs,
        mtime: new Date(entry.mtimeMs)
      }
    },

    async access(path: string): Promise<void> {
      if (!entries.has(norm(path))) fail('ENOENT', 'access', path)
    },

    async rm(path: string, options?: { recursive?: boolean; force?: boolean }): Promise<void> {
      const p = norm(path)
      const entry = entries.get(p)
      if (!entry) {
        if (options?.force) return
        fail('ENOENT', 'rm', path)
      }
      if (p === '/') fail('EINVAL', 'rm', path)
      if (entry.kind === 'dir' && !options?.recursive) fail('ERR_FS_EISDIR', 'rm', path)
      const gone = [p, ...below(p)]
      writes++
      for (const key of gone) entries.delete(key)
      await persist(gone.map((key) => ({ type: 'del', path: key })))
    },

    async rename(from: string, to: string): Promise<void> {
      const a = norm(from)
      const b = norm(to)
      const source = entries.get(a)
      if (!source) fail('ENOENT', 'rename', from)
      dirAt(parentOf(b), 'rename')
      if (a === b) return
      if (source.kind === 'dir' && b.startsWith(a + '/')) fail('EINVAL', 'rename', from)
      const target = entries.get(b)
      if (target) {
        if (source.kind === 'file' && target.kind === 'dir') fail('EISDIR', 'rename', from)
        if (source.kind === 'dir' && target.kind === 'file') fail('ENOTDIR', 'rename', from)
        if (source.kind === 'dir' && below(b).length > 0) fail('ENOTEMPTY', 'rename', from)
      }
      const moved = subtree(a, b)
      const ops: FsOp[] = []
      writes++
      for (const key of [a, ...below(a)]) {
        entries.delete(key)
        ops.push({ type: 'del', path: key })
      }
      for (const [key, entry] of moved) ops.push(put(key, entry))
      await persist(ops)
    },

    async copyFile(from: string, to: string): Promise<void> {
      const a = norm(from)
      const b = norm(to)
      const source = entries.get(a)
      if (!source) fail('ENOENT', 'copyfile', from)
      if (source.kind === 'dir') fail('EISDIR', 'copyfile', from)
      dirAt(parentOf(b), 'copyfile')
      if (entries.get(b)?.kind === 'dir') fail('EISDIR', 'copyfile', to)
      await persist([put(b, { kind: 'file', data: source.data?.slice(), mtimeMs: tick() })])
    },

    async cp(from: string, to: string, options?: { recursive?: boolean }): Promise<void> {
      const a = norm(from)
      const b = norm(to)
      const source = entries.get(a)
      if (!source) fail('ENOENT', 'cp', from)
      if (source.kind === 'dir') {
        if (!options?.recursive) fail('ERR_FS_EISDIR', 'cp', from)
        if (b === a || b.startsWith(a + '/')) fail('ERR_FS_CP_EINVAL', 'cp', to)
      }
      const { ops } = makeDirs(parentOf(b), 'cp')
      for (const [key, entry] of subtree(a, b)) {
        ops.push(put(key, { ...entry, data: entry.data?.slice(), mtimeMs: tick() }))
      }
      await persist(ops)
    },

    // ---- not part of fs/promises: what the sandbox needs on top ----

    /** The bytes of a file, right away. For image URLs, which the page needs without waiting. */
    readBytesSync(path: string): Uint8Array | null {
      const entry = entries.get(norm(path))
      return entry?.kind === 'file' ? (entry.data ?? new Uint8Array(0)) : null
    },

    existsSync(path: string): boolean {
      return entries.has(norm(path))
    },

    /** Loads what the backend holds. Call once before the services start. */
    async load(): Promise<void> {
      entries = await readBackend()
    },

    /**
     * Reads the backend again, after another tab wrote to it. Memory is swapped in one step, so a
     * read never sees an empty vault, and it starts over if this tab wrote while it was reading.
     */
    async reload(): Promise<void> {
      let before: number
      let loaded: Map<string, StoredEntry>
      do {
        before = writes
        await chain
        loaded = await readBackend()
      } while (writes !== before)
      entries = loaded
    },

    /** Deletes everything, in memory and in the backend. */
    async reset(): Promise<void> {
      resetEntries()
      await (chain = chain.then(() => backend.clear()))
      for (const listener of listeners) listener()
    },

    /** Called after every change has been saved. Returns an unsubscribe function. */
    onWrite(listener: () => void): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
  return api
}

export type SandboxFs = ReturnType<typeof createFs>

// ---- the module the build aliases `fs/promises` to ----

let current: SandboxFs = createFs(createMemoryBackend())

/** Points the module-level calls at a new filesystem (loaded from `backend`). */
export async function openBackend(backend: FsBackend): Promise<SandboxFs> {
  const next = createFs(backend)
  await next.load()
  current = next
  return next
}

export const getFs = (): SandboxFs => current

export const readFile = ((path: string, options?: Encoding) => current.readFile(path, options)) as {
  (path: string): Promise<Uint8Array>
  (path: string, options: 'utf8' | 'utf-8' | { encoding: string }): Promise<string>
}
export const writeFile = (path: string, data: string | Uint8Array): Promise<void> =>
  current.writeFile(path, data)
export const mkdir = (
  path: string,
  options?: { recursive?: boolean }
): Promise<string | undefined> => current.mkdir(path, options)
export const readdir = ((path: string, options?: { withFileTypes?: boolean }) =>
  current.readdir(path, options)) as {
  (path: string): Promise<string[]>
  (path: string, options: { withFileTypes: true }): Promise<Dirent[]>
}
export const stat = (path: string): Promise<Stats> => current.stat(path)
export const access = (path: string): Promise<void> => current.access(path)
export const rm = (
  path: string,
  options?: { recursive?: boolean; force?: boolean }
): Promise<void> => current.rm(path, options)
export const rename = (from: string, to: string): Promise<void> => current.rename(from, to)
export const copyFile = (from: string, to: string): Promise<void> => current.copyFile(from, to)
export const cp = (from: string, to: string, options?: { recursive?: boolean }): Promise<void> =>
  current.cp(from, to, options)
