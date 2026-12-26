import { exportToBlob } from '@excalidraw/excalidraw'

type Options = Parameters<typeof exportToBlob>[0]

/** A diagram as a PNG or JPEG at twice its size, on white. */
export function exportImage(
  scene: { elements: Options['elements']; appState?: object; files: Options['files'] },
  mimeType: 'image/png' | 'image/jpeg'
): Promise<Blob> {
  return exportToBlob({
    elements: scene.elements,
    appState: {
      ...scene.appState,
      // The canvas background is see-through on screen (dot grid behind it), so the export
      // paints white explicitly. A transparent PNG hides the dark default strokes in dark viewers.
      exportBackground: true,
      viewBackgroundColor: '#ffffff',
      exportWithDarkMode: false,
      exportScale: 2
    },
    files: scene.files,
    mimeType,
    quality: 0.92,
    exportPadding: 24,
    // exportScale alone is ignored by exportToBlob, so ask for the 2x size directly.
    getDimensions: (width, height) => ({ width: width * 2, height: height * 2, scale: 2 })
  })
}
