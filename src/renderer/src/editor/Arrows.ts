import { Extension, InputRule } from '@tiptap/core'

/** Typed text that turns into an arrow. Only the typed characters count; pasted text is untouched. */
export const ARROWS: ReadonlyArray<{ find: RegExp; replace: string }> = [
  { find: /->$/, replace: '→' },
  { find: /=>$/, replace: '⇒' }
]

/**
 * `->` becomes `→` and `=>` becomes `⇒` as you type. Backspace straight after undoes it
 * (TipTap's `undoInputRule`). Skipped inside inline code; code blocks never run input rules.
 * Saved as the Unicode character, so the Markdown needs no special handling.
 */
export const Arrows = Extension.create({
  name: 'arrows',

  addInputRules() {
    return ARROWS.map(
      ({ find, replace }) =>
        new InputRule({
          find,
          handler: ({ state, range }) => {
            const marks = state.doc.resolve(range.from).marks()
            if (marks.some((mark) => mark.type.name === 'code')) return null
            // The typed ">" is not in the document yet, so the range is just the "-" or "=".
            state.tr.insertText(replace, range.from, range.to)
            return undefined
          }
        })
    )
  }
})
