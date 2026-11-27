import { common, createLowlight } from 'lowlight'

/** One syntax highlighter shared by the editor and the tests. */
export const lowlight = createLowlight(common)

export const MERMAID = 'mermaid'

/** Display names for the languages lowlight ships in its `common` set. */
const LABELS: Record<string, string> = {
  arduino: 'Arduino',
  bash: 'Bash',
  c: 'C',
  cpp: 'C++',
  csharp: 'C#',
  css: 'CSS',
  diff: 'Diff',
  go: 'Go',
  graphql: 'GraphQL',
  ini: 'INI',
  java: 'Java',
  javascript: 'JavaScript',
  json: 'JSON',
  kotlin: 'Kotlin',
  less: 'Less',
  lua: 'Lua',
  makefile: 'Makefile',
  markdown: 'Markdown',
  objectivec: 'Objective-C',
  perl: 'Perl',
  php: 'PHP',
  'php-template': 'PHP template',
  plaintext: 'Plain text',
  python: 'Python',
  'python-repl': 'Python REPL',
  r: 'R',
  ruby: 'Ruby',
  rust: 'Rust',
  scss: 'SCSS',
  shell: 'Shell session',
  sql: 'SQL',
  swift: 'Swift',
  typescript: 'TypeScript',
  vbnet: 'VB.NET',
  wasm: 'WebAssembly',
  xml: 'HTML / XML',
  yaml: 'YAML'
}

export interface LanguageOption {
  value: string
  label: string
}

/** Every language the dropdown offers, sorted by name, with Mermaid added (it is not highlighted). */
export const LANGUAGES: LanguageOption[] = [
  ...lowlight
    .listLanguages()
    .filter((value) => value !== 'plaintext') // the dropdown has its own "Plain text" entry
    .map((value) => ({ value, label: LABELS[value] ?? value })),
  { value: MERMAID, label: 'Mermaid' }
].sort((a, b) => a.label.localeCompare(b.label))

/** Names that mean "no language", so a block fenced as ```text shows as Plain text. */
export const isPlainText = (language: string | null | undefined): boolean =>
  !language || ['plaintext', 'text', 'txt'].includes(language)

/** The name shown for a stored language, which may be an alias such as "ts" or something unknown. */
export function languageLabel(language: string | null | undefined): string {
  if (!language || isPlainText(language)) return 'Plain text'
  const known = LANGUAGES.find((l) => l.value === language)
  if (known) return known.label
  const resolved = lowlight.registered(language)
    ? lowlight.highlight(language, '').data?.language
    : undefined
  return (typeof resolved === 'string' && LABELS[resolved]) || language
}
