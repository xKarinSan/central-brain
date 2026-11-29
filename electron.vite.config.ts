import { cpSync, createReadStream, existsSync, statSync } from 'fs'
import { join, resolve, sep } from 'path'
import { defineConfig } from 'electron-vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * Excalidraw loads its fonts from a CDN unless told where they are, and the app's CSP allows only
 * its own files. This serves the fonts shipped in the package at /excalidraw-assets/fonts while
 * developing and copies them next to the page in a build.
 */
function excalidrawFonts(): Plugin {
  const source = resolve('node_modules/@excalidraw/excalidraw/dist/prod/fonts')
  let outDir = ''
  return {
    name: 'excalidraw-fonts',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use('/excalidraw-assets/fonts', (req, res, next) => {
        const file = join(source, decodeURIComponent((req.url ?? '').split('?')[0]))
        if (!file.startsWith(source + sep) || !existsSync(file) || !statSync(file).isFile())
          return next()
        res.setHeader('Content-Type', 'font/woff2')
        createReadStream(file).pipe(res)
      })
    },
    writeBundle() {
      cpSync(source, join(outDir, 'excalidraw-assets', 'fonts'), { recursive: true })
    }
  }
}

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
        '@shared': resolve('src/shared')
      }
    },
    plugins: [react(), tailwindcss(), excalidrawFonts()]
  }
})
