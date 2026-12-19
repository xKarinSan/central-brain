/**
 * How a note refers to a diagram (plan 12): `[Title](diagram:<uuid>)` alone in a paragraph. The
 * note holds only the id, so moving, renaming or duplicating the diagram never rewrites a note.
 */
const UUID = '[0-9a-fA-F-]{36}'

/** The href of a diagram link, capturing the diagram's id. */
export const DIAGRAM_HREF = new RegExp(`^diagram:(${UUID})$`)

/** A whole line that is a diagram link, capturing the id. */
export const DIAGRAM_LINE = new RegExp(`^\\[(?:[^\\]\\\\]|\\\\.)*\\]\\(diagram:(${UUID})\\)\\s*$`)

const FENCE = /^\s*(```|~~~)/

export const diagramHref = (id: string): string => `diagram:${id}`

/** The diagram ids a note body refers to, in the order they appear, each once. Code fences are skipped. */
export function diagramRefs(body: string): string[] {
  const ids: string[] = []
  let inFence = false
  for (const line of body.split('\n')) {
    if (FENCE.test(line)) {
      inFence = !inFence
      continue
    }
    const id = inFence ? undefined : DIAGRAM_LINE.exec(line)?.[1]
    if (id && !ids.includes(id)) ids.push(id)
  }
  return ids
}
