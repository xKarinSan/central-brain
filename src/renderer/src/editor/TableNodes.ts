import { Extension, type AnyExtension } from '@tiptap/core'
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { TableMap, addRowAfter, selectionCell } from '@tiptap/pm/tables'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'

/** The picker offers at most this many rows and columns. */
export const MAX_TABLE_SIZE = 5

/**
 * Enter in a table cell moves to the cell below (adding a row after the last one), the way a
 * spreadsheet does. A cell holds exactly one paragraph, so Enter could not split it anyway, and
 * that keeps every table expressible as a GFM table.
 */
const TableEnter = Extension.create({
  name: 'tableEnter',
  addProseMirrorPlugins() {
    // Outlines the cell holding the cursor (design 02). CSS cannot do it: focus sits on the editor.
    return [
      new Plugin({
        key: new PluginKey('activeTableCell'),
        props: {
          decorations: ({ doc, selection }) => {
            const { $head } = selection
            for (let depth = $head.depth; depth > 0; depth--) {
              const name = $head.node(depth).type.name
              if (name === 'tableCell' || name === 'tableHeader') {
                const from = $head.before(depth)
                const node = $head.node(depth)
                return DecorationSet.create(doc, [
                  Decoration.node(from, from + node.nodeSize, { class: 'active-cell' })
                ])
              }
            }
            return DecorationSet.empty
          }
        }
      })
    ]
  },
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        if (!editor.isActive('table')) return false
        const { state, view } = editor
        const $cell = selectionCell(state)
        const table = $cell.node(-1)
        const start = $cell.start(-1)
        const rect = TableMap.get(table).findCell($cell.pos - start)
        if (rect.bottom >= TableMap.get(table).height) addRowAfter(state, view.dispatch)

        const next = view.state
        const $next = selectionCell(next)
        const map = TableMap.get($next.node(-1))
        const target = map.map[rect.bottom * map.width + rect.left]
        const pos = $next.start(-1) + target
        view.dispatch(next.tr.setSelection(TextSelection.near(next.doc.resolve(pos + 1))))
        return true
      }
    }
  }
})

interface TableState {
  out: string
  inTable: boolean
  write: (text: string) => void
  ensureNewLine: () => void
  renderInline: (node: unknown) => void
  closeBlock: (node: unknown) => void
}

interface PmNode {
  textContent: string
  firstChild: PmNode | null
  childCount: number
  forEach: (fn: (child: PmNode, offset: number, index: number) => void) => void
}

/** Writes a cell's inline content with every `|` escaped, since a bare pipe would split the cell. */
function writeCell(state: TableState, cell: PmNode): void {
  const content = cell.firstChild
  if (!content || !content.textContent.trim()) return
  const start = state.out.length
  state.renderInline(content)
  state.out = state.out.slice(0, start) + state.out.slice(start).replace(/(?<!\\)\|/g, '\\|')
}

/**
 * The table, written as a GFM table: a header row, a `| --- |` delimiter row, then the body. The
 * built-in serializer does not escape pipes, so a cell containing one would split in two on reload.
 */
const GfmTable = Table.extend({
  addStorage() {
    return {
      markdown: {
        serialize(state: TableState, node: PmNode) {
          state.inTable = true
          node.forEach((row, _offset, i) => {
            state.write('| ')
            row.forEach((cell, _o, j) => {
              if (j) state.write(' | ')
              writeCell(state, cell)
            })
            state.write(' |')
            state.ensureNewLine()
            if (i === 0) {
              const delimiters = Array.from({ length: row.childCount }, () => '---')
              state.write(`| ${delimiters.join(' | ')} |`)
              state.ensureNewLine()
            }
          })
          state.closeBlock(node)
          state.inTable = false
        },
        parse: {}
      }
    }
  }
})

/**
 * Tables stored as GFM. Columns share the width evenly (no resizing). Cells are limited to a single
 * paragraph, so every table can be written as a GFM table.
 */
export function tableExtensions(): AnyExtension[] {
  return [
    GfmTable.configure({ resizable: false }),
    TableRow,
    TableHeader.extend({ content: 'paragraph' }),
    TableCell.extend({ content: 'paragraph' }),
    TableEnter
  ]
}
