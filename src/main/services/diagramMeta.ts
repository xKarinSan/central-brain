/** Contents of diagrams/<uuid>/metadata.json. Keeps main.excalidraw schema-pure. */
export interface DiagramMeta {
  name: string
  isDeleted: boolean
  /** ISO timestamp. */
  lastModified: string
  /** ISO timestamp, or null when the diagram is not deleted. */
  deletedDate: string | null
}

/** Reads metadata.json text. Missing or invalid fields fall back to the given defaults. */
export function parseDiagramMeta(text: string, fallback: DiagramMeta): DiagramMeta {
  let raw: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object') return fallback
    raw = parsed as Record<string, unknown>
  } catch {
    return fallback
  }
  const isDeleted = typeof raw.isDeleted === 'boolean' ? raw.isDeleted : fallback.isDeleted
  return {
    name: typeof raw.name === 'string' && raw.name ? raw.name : fallback.name,
    isDeleted,
    lastModified: typeof raw.lastModified === 'string' ? raw.lastModified : fallback.lastModified,
    deletedDate: isDeleted
      ? typeof raw.deletedDate === 'string'
        ? raw.deletedDate
        : new Date(0).toISOString()
      : null
  }
}

export function serializeDiagramMeta(meta: DiagramMeta): string {
  return JSON.stringify(meta, null, 2) + '\n'
}
