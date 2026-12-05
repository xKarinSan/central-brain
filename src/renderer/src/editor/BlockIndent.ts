import { Extension, Node } from '@tiptap/core'
import { Fragment, type Node as PmNode } from '@tiptap/pm/model'
import { NodeSelection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'

interface MarkdownState {
  write: (text: string) => void
  closeBlock: (node: unknown) => void
  renderContent: (node: unknown) => void
}

/**
 * The children of a block. A block has children when it is followed by one of these: the blocks
 * inside it are its children, shown one level in. It is a sibling of the block, not inside it, so
 * every block type keeps its own shape (a paragraph cannot hold blocks, a code block cannot).
 *
 * Stored in the Markdown file as
 *
 *   <div data-indent>
 *
 *   inner Markdown
 *
 *   </div>
 *
 * Other Markdown tools show the inner blocks, just without the indent. Like a toggle's content,
 * the blocks between the tags are ordinary blocks, so lists, code and images work inside it.
 */
export const BlockIndent = Node.create({
  name: 'blockIndent',
  group: 'block',
  content: 'block+',
  defining: true,
  parseHTML: () => [{ tag: 'div[data-indent]' }],
  renderHTML: () => ['div', { 'data-indent': '' }, 0],
  addStorage() {
    return {
      markdown: {
        serialize(state: MarkdownState, node: PmNode) {
          state.write('<div data-indent>')
          state.closeBlock(node)
          state.renderContent(node)
          state.write('</div>')
          state.closeBlock(node)
        },
        parse: {}
      }
    }
  }
})

/** Where a block may be indented: directly in the page, a toggle's content or another indent. */
const HOMES = ['doc', 'detailsContent', 'blockIndent']
/** Blocks with their own Tab: lists nest their items, tables move between cells. */
const OWN_NESTING = ['bulletList', 'orderedList', 'table']

interface Target {
  /** Position where the block starts. */
  pos: number
  node: PmNode
  /** The node that holds the block (the page, a toggle's content or an indent) and the block's place in it. */
  home: PmNode
  index: number
}

/** The block the selection is in, at the level where blocks can be indented, or null. */
function targetBlock(state: EditorState): Target | null {
  const { selection } = state
  if (selection instanceof NodeSelection) {
    const $pos = state.doc.resolve(selection.from)
    if (!HOMES.includes($pos.parent.type.name) || OWN_NESTING.includes(selection.node.type.name))
      return null
    return { pos: selection.from, node: selection.node, home: $pos.parent, index: $pos.index() }
  }
  const { $from } = selection
  for (let depth = $from.depth; depth >= 1; depth--) {
    const home = $from.node(depth - 1)
    if (!HOMES.includes(home.type.name)) continue
    const node = $from.node(depth)
    if (OWN_NESTING.includes(node.type.name)) return null
    return { pos: $from.before(depth), node, home, index: $from.index(depth - 1) }
  }
  return null
}

/** The container that follows the block at `index` in `home`, if the block has children. */
function childrenAfter(home: PmNode, index: number): PmNode | null {
  const next = index + 1 < home.childCount ? home.child(index + 1) : null
  return next?.type.name === 'blockIndent' ? next : null
}

/**
 * Tab on a block: it becomes a child of the block directly above it, one level in. It needs a
 * block above it; the first block of a page, or of an indent, has nothing to go under. A block
 * that has children of its own takes them along. Because it can only go under the block above,
 * it ends up at most one level deeper than that block.
 */
export function indentBlock(state: EditorState): Transaction | null {
  const target = targetBlock(state)
  if (!target || target.index === 0) return null
  const above = target.home.child(target.index - 1)
  const own = childrenAfter(target.home, target.index)
  const moving = [target.node, ...(own ? [own] : [])] // its children stay its children
  const end = target.pos + target.node.nodeSize + (own ? own.nodeSize : 0)
  const offset = state.selection.from - target.pos // the selection's place inside the block
  const tr = state.tr
  if (above.type.name === 'blockIndent') {
    // The block above is the children of the block before it: join them.
    const abovePos = target.pos - above.nodeSize
    tr.replaceWith(abovePos, end, above.copy(above.content.append(Fragment.from(moving))))
    return restoreSelection(tr, state, abovePos + 1 + above.content.size, offset)
  }
  tr.replaceWith(target.pos, end, state.schema.nodes.blockIndent.create(null, moving))
  return restoreSelection(tr, state, target.pos + 1, offset)
}

/**
 * Shift+Tab on a block inside an indent: it moves out, to the level of the block it was under. The
 * blocks that came after it in that indent become its children, as in Notion.
 */
export function outdentBlock(state: EditorState): Transaction | null {
  const target = targetBlock(state)
  if (!target || target.home.type.name !== 'blockIndent') return null
  const { home, index } = target
  const containerPos = target.pos - childOffset(home, index) - 1
  const before = childrenOf(home).slice(0, index)
  const after = childrenOf(home).slice(index + 1)
  const nodes: PmNode[] = []
  let blockStart = containerPos
  if (before.length) {
    const kept = home.copy(Fragment.from(before))
    nodes.push(kept)
    blockStart += kept.nodeSize
  }
  nodes.push(target.node)
  if (after.length) {
    // The block's own children (the first of the rest, when it is an indent) stay with it; the
    // other blocks join them.
    const [first, ...rest] = after
    const children = first.type.name === 'blockIndent' ? [...childrenOf(first), ...rest] : after
    nodes.push(state.schema.nodes.blockIndent.create(null, children))
  }
  const tr = state.tr.replaceWith(containerPos, containerPos + home.nodeSize, nodes)
  return restoreSelection(tr, state, blockStart, state.selection.from - target.pos)
}

/** The blocks inside a container, as an array. */
function childrenOf(container: PmNode): PmNode[] {
  const out: PmNode[] = []
  container.forEach((c) => out.push(c))
  return out
}

/** Offset of the child at `index` from the start of the container's content. */
function childOffset(container: PmNode, index: number): number {
  let offset = 0
  for (let i = 0; i < index; i++) offset += container.child(i).nodeSize
  return offset
}

/** Selects the same place in the moved block: `blockStart` is where it starts now. */
function restoreSelection(
  tr: Transaction,
  state: EditorState,
  blockStart: number,
  offset: number
): Transaction {
  const pos = blockStart + offset
  if (state.selection instanceof NodeSelection) {
    tr.setSelection(NodeSelection.create(tr.doc, blockStart))
  } else {
    tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(pos, tr.doc.content.size)), 1))
  }
  return tr.scrollIntoView()
}

/**
 * Tab and Shift+Tab on any block that is not a list or a table (those have their own), and not a
 * code block (its Tab edits the code). Runs after them, which have a higher priority.
 */
export const BlockIndentKeys = Extension.create({
  name: 'blockIndentKeys',
  priority: 10,
  addKeyboardShortcuts() {
    return {
      Tab: ({ editor }) => {
        const tr = indentBlock(editor.state)
        if (tr) editor.view.dispatch(tr)
        return true // handled or not, the focus stays in the editor
      },
      'Shift-Tab': ({ editor }) => {
        const tr = outdentBlock(editor.state)
        if (tr) editor.view.dispatch(tr)
        return true
      }
    }
  }
})
