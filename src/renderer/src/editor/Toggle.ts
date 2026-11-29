import type { Editor } from '@tiptap/core'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import { TextSelection } from '@tiptap/pm/state'

interface MarkdownState {
  write: (text: string) => void
  closeBlock: (node: unknown) => void
  renderContent: (node: unknown) => void
}
interface PmNode {
  firstChild: { textContent: string } | null
  lastChild: unknown
}

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * A toggle: a title line with content that folds away. Stored as
 *
 *   <details><summary>Title</summary>
 *
 *   inner Markdown
 *
 *   </details>
 *
 * which GitHub and other Markdown tools show as a fold-out. The title is plain text. Whether it is
 * open is only how it looks on screen, so it is not saved.
 */
export const Toggle = Details.extend({
  addStorage() {
    return {
      markdown: {
        serialize(state: MarkdownState, node: PmNode) {
          const title = node.firstChild?.textContent ?? ''
          state.write(`<details><summary>${escapeHtml(title)}</summary>`)
          state.closeBlock(node)
          state.renderContent(node.lastChild)
          state.write('</details>')
          state.closeBlock(node)
        },
        parse: {
          // Markdown turns the lines between the tags into ordinary blocks, so a <details> arrives
          // as <summary> followed by loose blocks. Wrap those in the content element the schema needs.
          updateDOM(element: HTMLElement) {
            element.querySelectorAll('details').forEach((details) => {
              if (details.querySelector(':scope > div[data-type="detailsContent"]')) return
              let summary = details.querySelector(':scope > summary')
              if (!summary) {
                summary = document.createElement('summary')
                details.prepend(summary)
              }
              const content = document.createElement('div')
              content.setAttribute('data-type', 'detailsContent')
              for (const child of Array.from(details.childNodes)) {
                if (child === summary) continue
                const blank = child.nodeType === 3 && !(child.textContent ?? '').trim()
                if (!blank) content.append(child)
                else child.remove()
              }
              if (!content.children.length) content.append(document.createElement('p'))
              details.append(content)
            })
          }
        }
      }
    }
  }
}).configure({ persist: false })

/** Everything a toggle needs: the block, its title and its content. */
export const toggleExtensions = [Toggle, DetailsSummary, DetailsContent]

/** True when the selection is in a table, where a toggle is not allowed. */
export function inTable(editor: Editor): boolean {
  return editor.isActive('table')
}

/**
 * Turns the text block holding the cursor into a toggle whose title is that block's text, with an
 * empty line inside for the content. Marks in the text are dropped, since the title is plain text.
 */
export function wrapInToggle(editor: Editor): boolean {
  if (inTable(editor) || editor.isActive('detailsSummary')) return false
  const { schema } = editor
  const ok = editor
    .chain()
    .command(({ state, tr }) => {
      const { $from } = state.selection
      if (!$from.parent.isTextblock) return false
      const text = $from.parent.textContent
      const title = schema.nodes.detailsSummary.create(null, text ? schema.text(text) : null)
      const body = schema.nodes.detailsContent.create(null, schema.nodes.paragraph.create())
      const from = $from.before()
      tr.replaceWith(from, $from.after(), schema.nodes.details.create(null, [title, body]))
      // Inside the title: the toggle opens at `from`, and its title text starts one step further in.
      tr.setSelection(TextSelection.near(tr.doc.resolve(from + 2)))
      return true
    })
    .run()
  if (ok) openToggleAtSelection(editor)
  return ok
}

/** Opens the toggle the cursor is in, so a new one shows its empty line. */
export function openToggleAtSelection(editor: Editor): void {
  const { $from } = editor.state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name !== 'details') continue
    const dom = editor.view.nodeDOM($from.before(depth))
    if (dom instanceof HTMLElement && !dom.classList.contains('is-open'))
      dom.querySelector<HTMLButtonElement>(':scope > button')?.click()
    return
  }
}
