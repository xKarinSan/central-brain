import { VAULT_ROOT } from './api'
import type { SandboxFs } from './fs'

// The demo vault: real vault files, made by scripts/make-seed.mjs (npm run seed:sandbox).
const files = import.meta.glob('./seed/**/*', {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>

/** Where a seed file goes in the vault. Bookmarks sit loose in the seed, as the folder is hidden. */
const target = (key: string): string => {
  const relative = key.slice('./seed/'.length)
  return `${VAULT_ROOT}/${relative === 'bookmarks.json' ? '.central-brain/bookmarks.json' : relative}`
}

/** Copies the demo vault into an empty storage. */
export async function seedVault(fs: SandboxFs): Promise<void> {
  for (const [key, text] of Object.entries(files)) {
    const path = target(key)
    await fs.mkdir(path.slice(0, path.lastIndexOf('/')), { recursive: true })
    await fs.writeFile(path, text)
  }
}
