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
