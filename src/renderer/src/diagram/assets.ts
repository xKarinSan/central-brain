/**
 * Tells Excalidraw to load its fonts from the app instead of a CDN (see excalidrawFonts in
 * electron.vite.config.ts). It needs a full URL: a path starting with "/" would be resolved against
 * the page's origin, which is not usable for file:// pages.
 */
;(window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = new URL(
  './excalidraw-assets/',
  document.baseURI
).href

export {}
