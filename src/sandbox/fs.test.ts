import { IDBFactory } from 'fake-indexeddb'
import * as real from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createFs, type SandboxFs } from './fs'
import { createMemoryBackend, openIdbBackend } from './idb'

/**
 * The shim must behave like Node's fs/promises for every call the services make. Each case runs
 * the same steps against a real temp folder and against the shim and compares what comes back
 * (values, or the error code), so a difference is a bug in the shim.
 */

type Outcome = { ok: unknown } | { error: string }

async function outcome(step: () => Promise<unknown>): Promise<Outcome> {
  try {
    return { ok: await step() }
  } catch (err) {
    return { error: (err as NodeJS.ErrnoException).code ?? String(err) }
  }
}

interface Target {
  /** Calls fs/promises (or the shim) with paths under the target's own root. */
  fs: Pick<
    typeof real,
    | 'readFile'
    | 'writeFile'
    | 'mkdir'
    | 'readdir'
    | 'stat'
    | 'access'
    | 'rm'
    | 'rename'
    | 'copyFile'
    | 'cp'
  >
  root: string
  /** Turns whatever a call returned into something comparable between the two. */
  rel: (value: unknown) => unknown
}

let realRoot = ''
let shim: SandboxFs

function targets(): Target[] {
  const strip =
    (root: string) =>
    (value: unknown): unknown =>
      typeof value === 'string'
        ? value
            .replaceAll('\\', '/')
            .replace('//?/', '') // Windows may answer with a \\?\ extended path
            .replace(root.replaceAll('\\', '/'), '')
        : value
  return [
    {
      fs: real as unknown as Target['fs'],
      root: realRoot,
      rel: strip(realRoot)
    },
    { fs: shim as unknown as Target['fs'], root: '/root', rel: strip('/root') }
  ]
}

beforeEach(async () => {
  realRoot = await real.mkdtemp(join(tmpdir(), 'cb-fs-'))
  shim = createFs(createMemoryBackend())
  await shim.mkdir('/root')
})

afterEach(async () => {
  await real.rm(realRoot, { recursive: true, force: true })
})

/** Runs the steps on both targets and expects identical outcomes at every step. */
async function same(
  steps: ((t: Target, p: (name: string) => string) => Promise<unknown>)[]
): Promise<void> {
  const [a, b] = targets()
  const p = (t: Target) => (name: string) => join(t.root, name).replaceAll('\\', '/')
  for (const [i, step] of steps.entries()) {
    const left = await outcome(async () => a.rel(await step(a, p(a))))
    const right = await outcome(async () => b.rel(await step(b, p(b))))
    expect(right, `step ${i + 1}`).toEqual(left)
  }
}

const text = (t: Target, path: string): Promise<unknown> => t.fs.readFile(path, 'utf8')

describe('shim matches fs/promises', () => {
  it('writes and reads text and bytes', async () => {
    await same([
      (t, p) => t.fs.writeFile(p('a.txt'), 'héllo'),
      (t, p) => text(t, p('a.txt')),
      async (t, p) => [...(await t.fs.readFile(p('a.txt')))],
      (t, p) => t.fs.writeFile(p('a.txt'), new Uint8Array([1, 2, 3])),
      async (t, p) => [...(await t.fs.readFile(p('a.txt')))],
      (t, p) => t.fs.readFile(p('missing.txt'), 'utf8'),
      (t, p) => t.fs.writeFile(p('nope/a.txt'), 'x')
    ])
  })

  it('makes folders, with and without recursive', async () => {
    await same([
      (t, p) => t.fs.mkdir(p('a')),
      (t, p) => t.fs.mkdir(p('a')),
      (t, p) => t.fs.mkdir(p('x/y')),
      (t, p) => t.fs.mkdir(p('x/y/z'), { recursive: true }),
      (t, p) => t.fs.mkdir(p('x/y/z'), { recursive: true }),
      (t, p) => t.fs.writeFile(p('file'), 'f'),
      (t, p) => t.fs.mkdir(p('file'), { recursive: true }),
      (t, p) => t.fs.mkdir(p('file/inside'), { recursive: true })
    ])
  })

  it('lists folders, plain and with file types', async () => {
    await same([
      (t, p) => t.fs.mkdir(p('d/sub'), { recursive: true }),
      (t, p) => t.fs.writeFile(p('d/b.txt'), 'b'),
      (t, p) => t.fs.writeFile(p('d/a.txt'), 'a'),
      async (t, p) => (await t.fs.readdir(p('d'))).sort(),
      async (t, p) =>
        (await t.fs.readdir(p('d'), { withFileTypes: true }))
          .map((e) => [e.name, e.isFile(), e.isDirectory()])
          .sort(),
      (t, p) => t.fs.readdir(p('missing')),
      (t, p) => t.fs.readdir(p('d/a.txt'))
    ])
  })

  it('stats files and folders', async () => {
    await same([
      (t, p) => t.fs.mkdir(p('d')),
      (t, p) => t.fs.writeFile(p('d/f'), 'abcd'),
      async (t, p) => {
        const s = await t.fs.stat(p('d/f'))
        return [s.isFile(), s.isDirectory(), s.size, s.mtime instanceof Date]
      },
      async (t, p) => (await t.fs.stat(p('d'))).isDirectory(),
      (t, p) => t.fs.stat(p('missing')),
      (t, p) => t.fs.access(p('d/f')),
      (t, p) => t.fs.access(p('missing'))
    ])
  })

  it('removes files and folders, with recursive and force', async () => {
    await same([
      (t, p) => t.fs.mkdir(p('d/e'), { recursive: true }),
      (t, p) => t.fs.writeFile(p('d/e/f'), 'f'),
      (t, p) => t.fs.rm(p('d')),
      (t, p) => t.fs.rm(p('d'), { recursive: true }),
      (t, p) => t.fs.readdir(p('d')),
      (t, p) => t.fs.rm(p('d')),
      (t, p) => t.fs.rm(p('d'), { force: true }),
      (t, p) => t.fs.rm(p('d'), { recursive: true, force: true })
    ])
  })

  it('renames files over files, and folders with their contents', async () => {
    await same([
      (t, p) => t.fs.writeFile(p('a.tmp'), 'new'),
      (t, p) => t.fs.writeFile(p('a'), 'old'),
      (t, p) => t.fs.rename(p('a.tmp'), p('a')),
      (t, p) => text(t, p('a')),
      (t, p) => t.fs.readFile(p('a.tmp')),
      (t, p) => t.fs.mkdir(p('d/inner'), { recursive: true }),
      (t, p) => t.fs.writeFile(p('d/inner/f'), 'f'),
      (t, p) => t.fs.rename(p('d'), p('moved')),
      (t, p) => text(t, p('moved/inner/f')),
      (t, p) => t.fs.readdir(p('d')),
      (t, p) => t.fs.rename(p('missing'), p('x')),
      (t, p) => t.fs.rename(p('a'), p('nofolder/a'))
    ])
  })

  it('copies files and folders', async () => {
    await same([
      (t, p) => t.fs.mkdir(p('src/sub'), { recursive: true }),
      (t, p) => t.fs.writeFile(p('src/f'), 'f'),
      (t, p) => t.fs.writeFile(p('src/sub/g'), 'g'),
      (t, p) => t.fs.copyFile(p('src/f'), p('copy.txt')),
      (t, p) => text(t, p('copy.txt')),
      (t, p) => t.fs.copyFile(p('missing'), p('x')),
      (t, p) => t.fs.cp(p('src'), p('dest')),
      (t, p) => t.fs.cp(p('src'), p('dest'), { recursive: true }),
      (t, p) => text(t, p('dest/sub/g')),
      (t, p) => t.fs.cp(p('missing'), p('dest2'), { recursive: true })
    ])
  })
})

describe('shim only', () => {
  it('refuses to replace a folder that is not empty (ENOTEMPTY, as on Linux and macOS)', async () => {
    await shim.mkdir('/a/b', { recursive: true })
    await shim.mkdir('/c/d', { recursive: true })
    await expect(shim.rename('/a', '/c')).rejects.toMatchObject({ code: 'ENOTEMPTY' })
  })

  it('does not rename a folder into itself', async () => {
    await shim.mkdir('/a/b', { recursive: true })
    await expect(shim.rename('/a', '/a/b/a')).rejects.toMatchObject({ code: 'EINVAL' })
  })

  it('gives every write a later modified time, even within one millisecond', async () => {
    await shim.writeFile('/f', 'one')
    const first = (await shim.stat('/f')).mtimeMs
    await shim.writeFile('/f', 'two')
    expect((await shim.stat('/f')).mtimeMs).toBeGreaterThan(first)
  })

  it('reads bytes synchronously for image URLs', async () => {
    await shim.mkdir('/n')
    await shim.writeFile('/n/i.png', new Uint8Array([9, 8]))
    expect([...shim.readBytesSync('/n/i.png')!]).toEqual([9, 8])
    expect(shim.readBytesSync('/n/none.png')).toBeNull()
    expect(shim.readBytesSync('/n')).toBeNull()
  })

  it('keeps a copy of what was written, so changing the original does nothing', async () => {
    const bytes = new Uint8Array([1, 2])
    await shim.writeFile('/f', bytes)
    bytes[0] = 99
    expect([...shim.readBytesSync('/f')!]).toEqual([1, 2])
  })
})

describe('persistence', () => {
  it('comes back after the filesystem is rebuilt from IndexedDB', async () => {
    const factory = new IDBFactory()
    const first = createFs(await openIdbBackend(factory, 'test-db'))
    await first.load()
    await first.mkdir('/vault/notes/one', { recursive: true })
    await first.writeFile('/vault/notes/one/main.md', 'hello')
    await first.writeFile('/vault/notes/one/main.md.1.tmp', 'half written')
    await first.rename('/vault/notes/one/main.md.1.tmp', '/vault/notes/one/main.md')
    await first.mkdir('/vault/gone')
    await first.rm('/vault/gone', { recursive: true })

    const second = createFs(await openIdbBackend(factory, 'test-db'))
    await second.load()
    expect(await second.readFile('/vault/notes/one/main.md', 'utf8')).toBe('half written')
    expect(await second.readdir('/vault')).toEqual(['notes'])
    expect(await second.readdir('/vault/notes/one')).toEqual(['main.md']) // the .tmp was never stored
  })

  it('tells listeners after a change is saved, and not for a temp file alone', async () => {
    const fs = createFs(createMemoryBackend())
    let calls = 0
    fs.onWrite(() => calls++)
    await fs.mkdir('/a')
    await fs.writeFile('/a/f.tmp', 'x')
    expect(calls).toBe(1)
    await fs.rename('/a/f.tmp', '/a/f')
    expect(calls).toBe(2)
  })

  it('reset empties memory and the backend', async () => {
    const factory = new IDBFactory()
    const fs = createFs(await openIdbBackend(factory, 'reset-db'))
    await fs.load()
    await fs.mkdir('/v')
    await fs.reset()
    expect(fs.existsSync('/v')).toBe(false)
    const again = createFs(await openIdbBackend(factory, 'reset-db'))
    await again.load()
    expect(again.existsSync('/v')).toBe(false)
  })

  it('reload picks up what another instance wrote', async () => {
    const factory = new IDBFactory()
    const a = createFs(await openIdbBackend(factory, 'tabs-db'))
    const b = createFs(await openIdbBackend(factory, 'tabs-db'))
    await a.load()
    await b.load()
    await a.mkdir('/shared')
    expect(b.existsSync('/shared')).toBe(false)
    await b.reload()
    expect(b.existsSync('/shared')).toBe(true)
  })
})
