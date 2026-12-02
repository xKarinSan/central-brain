import { resolve } from 'path'
import { configDefaults, defineConfig } from 'vitest/config'

// Same aliases as the renderer build in electron.vite.config.ts.
const alias = {
  '@renderer': resolve('src/renderer/src'),
  '@shared': resolve('src/shared')
}

// The sandbox build swaps Node's fs, path and crypto for browser versions (vite.sandbox.config.ts).
// The tests that run the real services on that shim get the same swap.
const SANDBOX_TESTS = ['src/sandbox/api.test.ts', 'src/sandbox/seed.test.ts']
const shims = [
  { find: /^fs\/promises$/, replacement: resolve('src/sandbox/fs.ts') },
  { find: /^path$/, replacement: resolve('src/sandbox/path.ts') },
  { find: /^crypto$/, replacement: resolve('src/sandbox/crypto.ts') }
]

export default defineConfig({
  resolve: { alias },
  define: { __SANDBOX__: false },
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'app', exclude: [...configDefaults.exclude, ...SANDBOX_TESTS] }
      },
      {
        extends: true,
        resolve: { alias: shims },
        test: { name: 'sandbox', include: SANDBOX_TESTS }
      }
    ]
  }
})
