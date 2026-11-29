import type { Editor } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { Selection } from '@tiptap/pm/state'
import { inTable, wrapInToggle } from './Toggle'

export type BlockKind =
  'text' | 'h1' | 'h2' | 'h3' | 'bullet' | 'ordered' | 'quote' | 'code' | 'toggle'

/** The block types a block can be turned into, in menu order. */
export const BLOCK_KINDS: ReadonlyArray<{ kind: BlockKind; label: string; icon: string }> = [
  { kind: 'text', label: 'Text', icon: 'Aa' },
  { kind: 'h1', label: 'Heading 1', icon: 'H1' },
  { kind: 'h2', label: 'Heading 2', icon: 'H2' },
  { kind: 'h3', label: 'Heading 3', icon: 'H3' },
  { kind: 'bullet', label: 'Bulleted list', icon: '•' },
  { kind: 'ordered', label: 'Numbered list', icon: '1.' },
  { kind: 'quote', label: 'Quote', icon: '❝' },
  { kind: 'code', label: 'Code', icon: '{ }' },
  { kind: 'toggle', label: 'Toggle', icon: '▸' }
]

/** Blocks whose text can change type. Images, tables, cards and child pages cannot. */
const CONVERTIBLE = ['paragraph', 'heading', 'codeBlock', 'listItem', 'blockquote']

export function isConvertible(node: Node | null | undefined): boolean {
  return !!node && CONVERTIBLE.includes(node.type.name)
}

/** The type of the block the selection is in. */
export function currentKind(editor: Editor): BlockKind {
  if (editor.isActive('heading', { level: 1 })) return 'h1'
  if (editor.isActive('heading', { level: 2 })) return 'h2'
  if (editor.isActive('heading', { level: 3 })) return 'h3'
  if (editor.isActive('codeBlock')) return 'code'
  if (editor.isActive('bulletList')) return 'bullet'
  if (editor.isActive('orderedList')) return 'ordered'
  if (editor.isActive('blockquote')) return 'quote'
  return 'text'
}

/**
 * Turns a block into another type, keeping its text. With `pos` it is the block at that position
 * (what the grip is next to); without it, the block(s) the selection is in. The block is first
 * reset to a plain paragraph (which also lifts it out of a list or quote), then given the new type.
 */
export function turnInto(editor: Editor, kind: BlockKind, pos?: number): void {
  // A toggle's title is not a paragraph, and a toggle cannot go in a table cell.
  if (editor.isActive('detailsSummary') && pos === undefined) return
  if (kind === 'toggle' && inTable(editor)) return
  const chain = editor.chain().focus()
  if (pos !== undefined) {
    const node = editor.state.doc.nodeAt(pos)
    if (!isConvertible(node)) return
    // Go inside the block, to its first line of text.
    chain.setTextSelection(Selection.near(editor.state.doc.resolve(pos + 1)).from)
  }
  chain.clearNodes()
  switch (kind) {
    case 'h1':
      chain.setHeading({ level: 1 })
      break
    case 'h2':
      chain.setHeading({ level: 2 })
      break
    case 'h3':
      chain.setHeading({ level: 3 })
      break
    case 'bullet':
      chain.toggleBulletList()
      break
    case 'ordered':
      chain.toggleOrderedList()
      break
    case 'quote':
      chain.setBlockquote()
      break
    case 'code':
      chain.setCodeBlock()
      break
    default:
      break // text and toggle: the reset above, then the toggle is made below
  }
  chain.run()
  if (kind === 'toggle') wrapInToggle(editor)
}

/** Whether the block at `pos` may be copied. A child page link must stay unique. */
export function isDuplicable(node: Node | null | undefined): boolean {
  return !!node && node.type.name !== 'childPage'
}

export function duplicateBlock(editor: Editor, pos: number): void {
  const node = editor.state.doc.nodeAt(pos)
  if (!node || !isDuplicable(node)) return
  editor.view.dispatch(editor.state.tr.insert(pos + node.nodeSize, node.copy(node.content)))
  editor.commands.focus()
}

export function deleteBlock(editor: Editor, pos: number): void {
  if (!editor.state.doc.nodeAt(pos)) return
  editor.chain().focus().setNodeSelection(pos).deleteSelection().run()
}
