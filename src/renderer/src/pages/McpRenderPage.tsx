// First: it says where Excalidraw's fonts are, which has to be set before Excalidraw loads.
import '../diagram/assets'
import { convertToExcalidrawElements } from '@excalidraw/excalidraw'
import { parseMermaidToExcalidraw } from '@excalidraw/mermaid-to-excalidraw'
import { useEffect } from 'react'
import { exportImage } from '../diagram/exportImage'
import { parseScene } from '../diagram/scene'

declare global {
  interface Window {
    /** The drawing jobs the main process runs in a hidden window (plan 13). */
    cbRender?: {
      mermaid(source: string): Promise<{ json: string; nodes: number; edges: number }>
      image(json: string, format: 'png' | 'jpeg'): Promise<string>
    }
  }
}

async function mermaid(source: string): Promise<{ json: string; nodes: number; edges: number }> {
  const result = await parseMermaidToExcalidraw(source, {
    maxTextSize: 50_000
  })
  // Text is measured to lay out the labels, so the fonts for it have to be loaded. Drawing a first
  // version loads them; the elements are then made again with the real measurements.
  const build = (): ReturnType<typeof convertToExcalidrawElements> =>
    convertToExcalidrawElements(structuredClone(result.elements) as never)
  await exportImage({ elements: build() as never, files: null }, 'image/png')
  await document.fonts.ready
  const elements = build()
  // Types the converter cannot draw as shapes come out as one picture of the whole diagram.
  if (elements.some((e) => e.type === 'image'))
    throw new Error(
      'This diagram type only converts to a picture. Use a flowchart, or put the Mermaid in a ' +
        '```mermaid code block in a note.'
    )
  if (elements.length === 0) throw new Error('The diagram is empty.')
  const scene = {
    type: 'excalidraw',
    version: 2,
    source: 'central-brain',
    elements,
    appState: { viewBackgroundColor: '#ffffff' },
    files: {}
  }
  const count = (match: (type: string) => boolean): number =>
    elements.filter((e) => match(e.type)).length
  return {
    json: JSON.stringify(scene, null, 2) + '\n',
    nodes: count((t) => t !== 'text' && t !== 'arrow' && t !== 'line' && t !== 'frame'),
    edges: count((t) => t === 'arrow')
  }
}

async function image(json: string, format: 'png' | 'jpeg'): Promise<string> {
  const scene = parseScene(json)
  if (!scene.ok) throw new Error('The diagram file cannot be read.')
  const blob = await exportImage(
    {
      elements: scene.elements.filter((e) => !e.isDeleted) as never,
      appState: scene.appState,
      files: scene.files as never
    },
    format === 'jpeg' ? 'image/jpeg' : 'image/png'
  )
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('The picture could not be read.'))
    reader.readAsDataURL(blob)
  })
  return url.slice(url.indexOf(',') + 1)
}

/** An empty page that offers drawing jobs to the main process. */
export function McpRenderPage(): null {
  useEffect(() => {
    window.cbRender = { mermaid, image }
    return () => {
      delete window.cbRender
    }
  }, [])
  return null
}
