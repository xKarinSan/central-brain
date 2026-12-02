import { readFileSync } from 'fs'
import { resolve } from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { excalidrawFonts } from './config/excalidrawFonts'

/**
 * The web sandbox: the app's renderer and its real main-process services running in a page, with
 * Node's fs, path and crypto replaced by browser versions (src/sandbox). Built to out/sandbox and
 * served from GitHub Pages under /central-brain/. See docs/plans/backlog/06-web-sandbox.md.
 */
const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }

export default defineConfig({
  root: resolve('src/sandbox'),
  base: process.env.SANDBOX_BASE ?? '/central-brain/',
  publicDir: false,
  build: { outDir: resolve('out/sandbox'), emptyOutDir: true },
  resolve: {
    alias: [
      { find: '@renderer', replacement: resolve('src/renderer/src') },
      { find: '@shared', replacement: resolve('src/shared') },
      { find: /^fs\/promises$/, replacement: resolve('src/sandbox/fs.ts') },
      { find: /^path$/, replacement: resolve('src/sandbox/path.ts') },
      { find: /^crypto$/, replacement: resolve('src/sandbox/crypto.ts') }
    ]
  },
  define: {
    __SANDBOX__: true,
    __APP_VERSION__: JSON.stringify(pkg.version),
    __COMMIT__: JSON.stringify((process.env.GITHUB_SHA ?? 'dev').slice(0, 7)),
    // atomicWrite names its temp file after the process; there is none in a page.
    'process.pid': '0'
  },
  plugins: [react(), tailwindcss(), excalidrawFonts()]
})
