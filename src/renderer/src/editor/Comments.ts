import { Extension, type Editor } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

/** The text a comment is attached to, as positions in the open document. */
export interface CommentRange {
  id: string
  from: number
  to: number
}

interface CommentsState {
  ranges: CommentRange[]
  active: string | null
}

type CommentsMeta =
  | { type: 'set'; ranges: CommentRange[] }
  | { type: 'add'; range: CommentRange }
  | { type: 'remove'; id: string }
  | { type: 'rename'; from: string; to: string }
  | { type: 'active'; id: string | null }

export const commentsKey = new PluginKey<CommentsState>('comments')

/** Sent on window when text with a comment is clicked, with `{ id }` as its detail. */
export const COMMENT_CLICK_EVENT = 'cb-comment-click'

/** The id of the text being commented on while its first comment is still being written. */
export const DRAFT_ID = 'draft'

/**
 * Highlights the text that has comments. These are decorations, not marks, so the Markdown stays
 * as it was: the comments themselves are in `comments.json` (see useComments.ts). The ranges move
 * with the text as you type; text that is deleted takes its range with it.
 */
export const Comments = Extension.create({
  name: 'comments',

  addProseMirrorPlugins() {
    return [
      new Plugin<CommentsState>({
        key: commentsKey,
        state: {
          init: () => ({ ranges: [], active: null }),
          apply(tr, value) {
            let { ranges, active } = value
            if (tr.docChanged) {
              ranges = ranges
                .map((r) => ({
                  id: r.id,
                  from: tr.mapping.map(r.from, 1), // text typed at the start stays outside
                  to: tr.mapping.map(r.to, -1) // and so does text typed at the end
                }))
                .filter((r) => r.to > r.from)
            }
            const meta = tr.getMeta(commentsKey) as CommentsMeta | undefined
            if (meta) {
              if (meta.type === 'set') ranges = meta.ranges
              else if (meta.type === 'add')
                ranges = [...ranges.filter((r) => r.id !== meta.range.id), meta.range]
              else if (meta.type === 'remove') ranges = ranges.filter((r) => r.id !== meta.id)
              else if (meta.type === 'rename')
                ranges = ranges.map((r) => (r.id === meta.from ? { ...r, id: meta.to } : r))
              else active = meta.id
            }
            return ranges === value.ranges && active === value.active ? value : { ranges, active }
          }
        },
        props: {
          decorations(state) {
            const s = commentsKey.getState(state)
            if (!s || s.ranges.length === 0) return null
            return DecorationSet.create(
              state.doc,
              s.ranges.map((r) =>
                Decoration.inline(r.from, r.to, {
                  class: `cb-comment${r.id === s.active ? ' cb-comment--active' : ''}${r.id === DRAFT_ID ? ' cb-comment--draft' : ''}`,
                  'data-comment-id': r.id
                })
              )
            )
          },
          handleClick(view, pos) {
            const s = commentsKey.getState(view.state)
            // The innermost range, when comments overlap, is the shortest one around the click.
            const hit = s?.ranges
              .filter((r) => r.id !== DRAFT_ID && pos >= r.from && pos <= r.to)
              .sort((a, b) => a.to - a.from - (b.to - b.from))[0]
            if (hit)
              window.dispatchEvent(new CustomEvent(COMMENT_CLICK_EVENT, { detail: { id: hit.id } }))
            return false // the click still places the cursor
          }
        }
      })
    ]
  }
})

function send(editor: Editor, meta: CommentsMeta): void {
  if (editor.isDestroyed) return
  editor.view.dispatch(editor.state.tr.setMeta(commentsKey, meta).setMeta('addToHistory', false))
}

/** Where the commented text is now. */
export const getCommentRanges = (editor: Editor): CommentRange[] =>
  commentsKey.getState(editor.state)?.ranges ?? []

export const setCommentRanges = (editor: Editor, ranges: CommentRange[]): void =>
  send(editor, { type: 'set', ranges })

export const addCommentRange = (editor: Editor, range: CommentRange): void =>
  send(editor, { type: 'add', range })

export const removeCommentRange = (editor: Editor, id: string): void =>
  send(editor, { type: 'remove', id })

export const renameCommentRange = (editor: Editor, from: string, to: string): void =>
  send(editor, { type: 'rename', from, to })

/** Marks one comment's text as the one being looked at, or none with null. */
export const setActiveComment = (editor: Editor, id: string | null): void =>
  send(editor, { type: 'active', id })
