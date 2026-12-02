/** What the filesystem shim stores for one path. A directory has no data. */
export interface StoredEntry {
  kind: 'file' | 'dir'
  data?: Uint8Array
  mtimeMs: number
}

export type FsOp = { type: 'put'; path: string; entry: StoredEntry } | { type: 'del'; path: string }

/** Where the shim keeps its files between visits. IndexedDB in the browser, memory in tests. */
export interface FsBackend {
  /** Every stored path with its entry. */
  load(): Promise<[string, StoredEntry][]>
  /** Applies the operations as one unit, in order. */
  apply(ops: FsOp[]): Promise<void>
  /** Removes everything. */
  clear(): Promise<void>
}

const DB_NAME = 'central-brain-sandbox'
const STORE = 'files'

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
  })
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'))
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
  })
}

/** Opens the sandbox database. Rejects when IndexedDB is missing or blocked (some private modes). */
export function openIdbBackend(
  factory: IDBFactory = indexedDB,
  name = DB_NAME
): Promise<FsBackend> {
  return new Promise((resolve, reject) => {
    let opening: IDBOpenDBRequest
    try {
      opening = factory.open(name, 1)
    } catch (err) {
      reject(err)
      return
    }
    opening.onupgradeneeded = () => {
      if (!opening.result.objectStoreNames.contains(STORE)) opening.result.createObjectStore(STORE)
    }
    opening.onerror = () => reject(opening.error ?? new Error('Could not open IndexedDB'))
    opening.onblocked = () => reject(new Error('IndexedDB is blocked by another tab'))
    opening.onsuccess = () => {
      const db = opening.result
      // Another tab asked to upgrade or delete the database: let go of it.
      db.onversionchange = () => db.close()
      resolve({
        async load() {
          const tx = db.transaction(STORE, 'readonly')
          const store = tx.objectStore(STORE)
          const [keys, values] = await Promise.all([
            request(store.getAllKeys()),
            request(store.getAll())
          ])
          return keys.map((key, i) => [String(key), values[i] as StoredEntry])
        },
        async apply(ops) {
          if (ops.length === 0) return
          const tx = db.transaction(STORE, 'readwrite')
          const store = tx.objectStore(STORE)
          for (const op of ops) {
            if (op.type === 'put') store.put(op.entry, op.path)
            else store.delete(op.path)
          }
          await done(tx)
        },
        async clear() {
          const tx = db.transaction(STORE, 'readwrite')
          tx.objectStore(STORE).clear()
          await done(tx)
        }
      })
    }
  })
}

/** A backend that keeps nothing between visits. Used when IndexedDB is unavailable, and in tests. */
export function createMemoryBackend(): FsBackend {
  const stored = new Map<string, StoredEntry>()
  return {
    load: async () => [...stored.entries()],
    apply: async (ops) => {
      for (const op of ops) {
        if (op.type === 'put') stored.set(op.path, op.entry)
        else stored.delete(op.path)
      }
    },
    clear: async () => stored.clear()
  }
}
