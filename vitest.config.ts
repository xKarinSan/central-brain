import { resolve } from 'path'
import { defineConfig } from 'vitest/config'

// Same aliases as the renderer build in electron.vite.config.ts.
export default defineConfig({
  resolve: {
    alias: {
      '@renderer': resolve('src/renderer/src'),
      '@shared': resolve('src/shared')
    }
  }
})
