const FENCE = /^\s*(```|~~~)/
const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/g

/**
 * Removes the child page link line(s) `[Title](./<childId>/main.md)` from a note body, along with
 * the blank line that separated it, so no gap is left. Lines inside code fences are untouched.
 */
export function removeChildLink(body: string, childId: string): string {
  const escaped = childId.replace(REGEX_SPECIALS, '\\$&')
  const link = new RegExp(`^\\[(?:[^\\]\\\\]|\\\\.)*\\]\\(\\./${escaped}/main\\.md\\)\\s*$`)
  const lines = body.split('\n')
  const out: string[] = []
  let inFence = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (FENCE.test(line)) inFence = !inFence
    if (inFence || !link.test(line)) {
      out.push(line)
      continue
    }
    const next = lines[i + 1]
    const before = out[out.length - 1]
    // Drop one neighbouring blank line so two paragraphs do not end up three lines apart.
    if (before !== undefined && before.trim() === '' && (next === undefined || next.trim() === ''))
      out.pop()
    else if (before === undefined && next !== undefined && next.trim() === '') i++
  }
  return out.join('\n')
}

const escapeTitle = (title: string): string => title.replace(/([[\]\\])/g, '\\$1')

/** Matches a whole line holding the child page link for `childId`. */
function childLinkLine(childId: string): RegExp {
  const escaped = childId.replace(REGEX_SPECIALS, '\\$&')
  return new RegExp(`^\\[(?:[^\\]\\\\]|\\\\.)*\\]\\(\\./${escaped}/main\\.md\\)\\s*$`)
}

/**
 * Adds the child page link line `[Title](./<childId>/main.md)` to a note body, as its own
 * paragraph: right after the link of `afterId` when that one is there, otherwise at the end.
 */
export function addChildLink(
  body: string,
  childId: string,
  title: string,
  afterId?: string
): string {
  const line = `[${escapeTitle(title || 'Untitled')}](./${childId}/main.md)`
  if (afterId) {
    const link = childLinkLine(afterId)
    const lines = body.split('\n')
    let inFence = false
    for (let i = 0; i < lines.length; i++) {
      if (FENCE.test(lines[i])) inFence = !inFence
      if (!inFence && link.test(lines[i])) {
        lines.splice(i + 1, 0, '', line)
        return lines.join('\n')
      }
    }
  }
  const trimmed = body.replace(/\s+$/, '')
  return trimmed === '' ? `${line}\n` : `${trimmed}\n\n${line}\n`
}

/** Points child page links at new ids (old id to new id). Lines inside code fences are untouched. */
export function remapChildLinks(body: string, ids: ReadonlyMap<string, string>): string {
  let inFence = false
  return body
    .split('\n')
    .map((line) => {
      if (FENCE.test(line)) inFence = !inFence
      if (inFence) return line
      return line.replace(/\(\.\/([0-9a-fA-F-]{36})\/main\.md\)/g, (whole, id: string) => {
        const next = ids.get(id)
        return next ? `(./${next}/main.md)` : whole
      })
    })
    .join('\n')
}
