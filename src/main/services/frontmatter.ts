export interface NoteMeta {
  title: string
  deleted: boolean
  deletedAt?: string
  lastUpdatedAt?: string
}

export interface ParsedNote {
  meta: NoteMeta
  body: string
}

const FENCE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/

function parseValue(raw: string): string | boolean {
  const v = raw.trim()
  if (v === 'true') return true
  if (v === 'false') return false
  if (v.startsWith('"')) {
    try {
      return JSON.parse(v) as string
    } catch {
      return v
    }
  }
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2)
    return v.slice(1, -1).replace(/''/g, "'")
  return v
}

/** Parses the four known frontmatter keys. Unknown keys are ignored. Missing frontmatter yields defaults. */
export function parseNote(text: string): ParsedNote {
  const meta: NoteMeta = { title: '', deleted: false }
  const m = FENCE.exec(text)
  if (!m) return { meta, body: text }
  for (const line of m[1].split(/\r?\n/)) {
    const idx = line.indexOf(':')
    if (idx < 1) continue
    const key = line.slice(0, idx).trim()
    const value = parseValue(line.slice(idx + 1))
    if (key === 'title' && typeof value === 'string') meta.title = value
    else if (key === 'deleted') meta.deleted = value === true
    else if (key === 'deletedAt' && typeof value === 'string') meta.deletedAt = value
    else if (key === 'lastUpdatedAt' && typeof value === 'string') meta.lastUpdatedAt = value
  }
  return { meta, body: text.slice(m[0].length) }
}

/** The title is written as a JSON string, which is valid YAML and safe for colons and quotes. */
export function serializeNote(meta: NoteMeta, body: string): string {
  const lines = ['---', `title: ${JSON.stringify(meta.title)}`]
  if (meta.deleted) lines.push('deleted: true')
  if (meta.deletedAt) lines.push(`deletedAt: ${meta.deletedAt}`)
  if (meta.lastUpdatedAt) lines.push(`lastUpdatedAt: ${meta.lastUpdatedAt}`)
  lines.push('---', '')
  return lines.join('\n') + body
}
