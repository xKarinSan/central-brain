import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { lowlight } from './languages'

interface MarkdownState {
  write: (text: string) => void
  text: (text: string, escape?: boolean) => void
  ensureNewLine: () => void
  closeBlock: (node: unknown) => void
}

/** A fence one backtick longer than any run of three or more inside the code, and at least three. */
export function fenceFor(code: string): string {
  const longest = Math.max(2, ...(code.match(/`{3,}/g) ?? []).map((run) => run.length))
  return '`'.repeat(longest + 1)
}

/**
 * A fenced code block with syntax highlighting. Stored as a Markdown fence with the language after
 * the opening backticks, so ```mermaid blocks stay plain Markdown. Schema only: the header, Copy
 * button and Mermaid preview live in CodeBlockView.tsx.
 */
export const CodeBlockNode = CodeBlockLowlight.extend({
  addStorage() {
    return {
      markdown: {
        // The built-in serializer always writes three backticks, which breaks a block whose code
        // contains a fence. This one lengthens the fence when it has to.
        serialize(
          state: MarkdownState,
          node: { attrs: { language?: string | null }; textContent: string }
        ) {
          const fence = fenceFor(node.textContent)
          state.write(`${fence}${node.attrs.language ?? ''}\n`)
          state.text(node.textContent, false)
          state.ensureNewLine()
          state.write(fence)
          state.closeBlock(node)
        },
        parse: {
          // The Markdown parser ends each fenced block's text with a newline that is not part of
          // the code. Left in, every block would show an extra blank line.
          updateDOM(element: HTMLElement) {
            element.querySelectorAll('pre > code').forEach((code) => {
              const text = code.textContent ?? ''
              if (text.endsWith('\n')) code.textContent = text.slice(0, -1)
            })
          }
        }
      }
    }
  }
}).configure({ lowlight, defaultLanguage: null })
