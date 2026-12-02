import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { excalidrawFonts } from './config/excalidrawFonts'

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
    // The web sandbox build sets this to true (vite.sandbox.config.ts); the app never does.
    define: { __SANDBOX__: false },
    plugins: [react(), tailwindcss(), excalidrawFonts()]
  }
})
