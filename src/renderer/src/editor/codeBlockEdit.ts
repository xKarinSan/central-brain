/**
 * Text edits for a code block's keyboard commands, as pure functions on the block's text. Offsets
 * are positions inside that text. Each edit returns the part of the text to replace (`from`, `to`),
 * what to put there, and where the selection goes afterwards (also inside the text).
 */

export interface TextEdit {
  from: number
  to: number
  insert: string
  selFrom: number
  selTo: number
}

/** One level of indentation. */
export const INDENT = '  '

/** Start of the line that holds `offset`. */
function lineStart(text: string, offset: number): number {
  return text.lastIndexOf('\n', offset - 1) + 1
}

/** The lines a selection touches. A selection that ends at a line's very start leaves that line out. */
function touchedLines(text: string, from: number, to: number): { start: number; end: number } {
  const start = lineStart(text, from)
  const effectiveTo = to > from && text[to - 1] === '\n' ? to - 1 : to
  const nl = text.indexOf('\n', effectiveTo)
  return { start, end: nl === -1 ? text.length : nl }
}

/** The whitespace at the start of the line that holds `offset`. */
export function lineIndent(text: string, offset: number): string {
  const start = lineStart(text, offset)
  return /^[ \t]*/.exec(text.slice(start, offset))?.[0] ?? ''
}

/** Whether the line before `offset` has something other than whitespace on it. */
export function lineHasContent(text: string, offset: number): boolean {
  return text.slice(lineStart(text, offset), offset).trim().length > 0
}

/**
 * Tab. With a selection that spans lines, every touched line gets one more indent. Otherwise the
 * indent is inserted at the caret (over the selection, if there is a one-line selection).
 */
export function indent(text: string, from: number, to: number): TextEdit {
  const lines = touchedLines(text, from, to)
  const block = text.slice(lines.start, lines.end)
  if (!block.includes('\n')) {
    return { from, to, insert: INDENT, selFrom: from + INDENT.length, selTo: from + INDENT.length }
  }
  const changed = block
    .split('\n')
    .map((line) => (line.length ? INDENT + line : line))
    .join('\n')
  const added = changed.length - block.length
  const firstAdded = block.split('\n')[0].length ? INDENT.length : 0
  return {
    from: lines.start,
    to: lines.end,
    insert: changed,
    selFrom: from + firstAdded,
    selTo: to + added - (text[to - 1] === '\n' && to > from ? 0 : 0)
  }
}

/** Shift+Tab: removes up to one indent (two spaces, or a tab) from every touched line. */
export function outdent(text: string, from: number, to: number): TextEdit | null {
  const lines = touchedLines(text, from, to)
  const block = text.slice(lines.start, lines.end)
  const parts = block.split('\n')
  const removed = parts.map((line) => /^(?: {1,2}|\t)/.exec(line)?.[0].length ?? 0)
  if (removed.every((n) => n === 0)) return null
  const changed = parts.map((line, i) => line.slice(removed[i])).join('\n')
  const total = removed.reduce((a, b) => a + b, 0)
  return {
    from: lines.start,
    to: lines.end,
    insert: changed,
    selFrom: Math.max(lines.start, from - removed[0]),
    selTo: Math.max(lines.start, to - total)
  }
}

/** Line-comment markers by lowlight language name. Languages with none are left out. */
const COMMENT: Record<string, string> = {
  arduino: '//',
  bash: '#',
  c: '//',
  cpp: '//',
  csharp: '//',
  go: '//',
  graphql: '#',
  ini: ';',
  java: '//',
  javascript: '//',
  js: '//',
  jsx: '//',
  kotlin: '//',
  less: '//',
  lua: '--',
  makefile: '#',
  objectivec: '//',
  perl: '#',
  php: '//',
  python: '#',
  r: '#',
  ruby: '#',
  rust: '//',
  scss: '//',
  shell: '#',
  sql: '--',
  swift: '//',
  typescript: '//',
  ts: '//',
  tsx: '//',
  yaml: '#',
  yml: '#'
}

/** The line-comment marker for a language, or null when it has none (or none is chosen). */
export function commentMarker(language: string | null | undefined): string | null {
  return COMMENT[(language ?? '').toLowerCase()] ?? null
}

/**
 * Mod+/: comments every touched line, or uncomments them when all the non-blank ones already are.
 * The marker goes after the indentation, followed by a space.
 */
export function toggleComment(
  text: string,
  from: number,
  to: number,
  marker: string
): TextEdit | null {
  const lines = touchedLines(text, from, to)
  const parts = text.slice(lines.start, lines.end).split('\n')
  const filled = parts.filter((l) => l.trim().length)
  if (!filled.length) return null
  const isComment = (l: string): boolean => l.trimStart().startsWith(marker)
  const uncomment = filled.every(isComment)
  const changed = parts.map((line) => {
    if (!line.trim().length) return line
    const pad = /^[ \t]*/.exec(line)![0]
    const rest = line.slice(pad.length)
    if (uncomment) {
      const after = rest.slice(marker.length)
      return pad + (after.startsWith(' ') ? after.slice(1) : after)
    }
    return `${pad}${marker} ${rest}`
  })
  const insert = changed.join('\n')
  const delta = insert.length - (lines.end - lines.start)
  const firstDelta = changed[0].length - parts[0].length
  return {
    from: lines.start,
    to: lines.end,
    insert,
    selFrom: Math.max(lines.start, from + firstDelta),
    selTo: Math.max(lines.start, to + delta)
  }
}
