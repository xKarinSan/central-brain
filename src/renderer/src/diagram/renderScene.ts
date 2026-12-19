/**
 * A scene file drawn as an SVG, for a diagram that has no cached thumbnail yet (an imported one
 * that was never opened). Null for an empty or unreadable scene. Excalidraw is loaded only now, so
 * a note without such a diagram never pays for it.
 */
export async function renderSceneSvg(json: string): Promise<string | null> {
  let scene: { elements?: { isDeleted?: boolean }[]; files?: Record<string, unknown> }
  try {
    scene = JSON.parse(json)
  } catch {
    return null
  }
  const elements = (scene.elements ?? []).filter((e) => !e.isDeleted)
  if (elements.length === 0) return null
  const { exportToSvg } = await import('@excalidraw/excalidraw')
  const svg = await exportToSvg({
    elements: elements as never,
    appState: { exportBackground: true, viewBackgroundColor: '#ffffff', exportWithDarkMode: false },
    files: (scene.files ?? {}) as never,
    exportPadding: 16,
    skipInliningFonts: true
  })
  return new XMLSerializer().serializeToString(svg)
}
