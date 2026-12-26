/** A diagram's scene described in words: its shapes, what they say and how they are connected. */

interface Element {
  id: string
  type: string
  isDeleted?: boolean
  text?: string
  originalText?: string
  containerId?: string | null
  startBinding?: { elementId: string } | null
  endBinding?: { elementId: string } | null
}

export interface DiagramSummary {
  shapes: { id: string; shape: string; label: string }[]
  connections: { from: string | null; to: string | null; label: string }[]
  texts: string[]
}

export function summarizeScene(json: string): DiagramSummary {
  const parsed = JSON.parse(json) as { elements?: Element[] }
  const elements = (parsed.elements ?? []).filter((e) => e && !e.isDeleted)
  const textOf = (e: Element): string => e.originalText ?? e.text ?? ''
  const labels = new Map<string, string>()
  for (const e of elements)
    if (e.type === 'text' && e.containerId) labels.set(e.containerId, textOf(e))
  const summary: DiagramSummary = { shapes: [], connections: [], texts: [] }
  const name = (id: string | undefined): string | null => (id ? labels.get(id) || id : null)
  for (const e of elements) {
    if (e.type === 'text') {
      if (!e.containerId) summary.texts.push(textOf(e))
    } else if (e.type === 'arrow' || e.type === 'line') {
      summary.connections.push({
        from: name(e.startBinding?.elementId),
        to: name(e.endBinding?.elementId),
        label: labels.get(e.id) ?? ''
      })
    } else {
      summary.shapes.push({ id: e.id, shape: e.type, label: labels.get(e.id) ?? '' })
    }
  }
  return summary
}
