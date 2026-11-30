/** Contents of projects/<uuid>/metadata.json. A project groups diagrams and other projects. */
export interface ProjectMeta {
  name: string
  description: string
  /** The project this one sits in, or null at the top level. */
  parent: string | null
  isDeleted: boolean
  /** ISO timestamp. */
  lastModified: string
  /** ISO timestamp, or null when the project is not deleted. */
  deletedDate: string | null
}

export const MAX_PROJECT_DESCRIPTION = 5000

/** Reads metadata.json text. Missing or invalid fields fall back to the given defaults. */
export function parseProjectMeta(text: string, fallback: ProjectMeta): ProjectMeta {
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
    description:
      typeof raw.description === 'string'
        ? raw.description.slice(0, MAX_PROJECT_DESCRIPTION)
        : fallback.description,
    parent: typeof raw.parent === 'string' && raw.parent ? raw.parent : null,
    isDeleted,
    lastModified: typeof raw.lastModified === 'string' ? raw.lastModified : fallback.lastModified,
    deletedDate: isDeleted
      ? typeof raw.deletedDate === 'string'
        ? raw.deletedDate
        : new Date(0).toISOString()
      : null
  }
}

export function serializeProjectMeta(meta: ProjectMeta): string {
  return JSON.stringify(meta, null, 2) + '\n'
}
