// @vitest-environment happy-dom
import { Editor } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { describe, expect, it } from 'vitest'
import { dragTargets } from './blockHandle'
import { baseExtensions } from './extensions'

/** Every node in a document, with its parent, scored the way the grip scores it. */
function scores(markdown: string): Record<string, number[]> {
  const editor = new Editor({ extensions: baseExtensions(), content: markdown })
  const out: Record<string, number[]> = {}
  editor.state.doc.descendants((node: Node, _pos: number, parent: Node | null) => {
    const name = node.type.name
    if (name === 'text') return
    ;(out[name] ??= []).push(dragTargets({ node, parent }))
  })
  editor.destroy()
  return out
}

describe('dragTargets', () => {
  it('lets the grip attach to ordinary blocks and to list items', () => {
    const s = scores('# Title\n\nText\n\n```ts\nx\n```\n\n- one\n- two')
    for (const name of ['heading', 'paragraph', 'codeBlock', 'listItem']) {
      expect(s[name]).toBeDefined()
      expect(s[name].some((score) => score === 0)).toBe(true)
    }
  })

  it('never attaches to a list as a whole, bulleted or ordered, at any level', () => {
    const s = scores('- a\n  - b\n    - c\n\n1. x\n   1. y')
    expect(s.bulletList.every((score) => score >= 1000)).toBe(true)
    expect(s.orderedList.every((score) => score >= 1000)).toBe(true)
    expect(s.listItem.every((score) => score === 0)).toBe(true) // every item, every level
  })

  it('attaches to a table as a whole but not to its rows, cells or their paragraphs', () => {
    const s = scores('| A | B |\n| --- | --- |\n| 1 | 2 |')
    expect(s.table).toEqual([0])
    for (const name of ['tableRow', 'tableHeader', 'tableCell'])
      expect(s[name].every((score) => score >= 1000)).toBe(true)
    // the paragraph inside every cell
    expect(s.paragraph.every((score) => score >= 1000)).toBe(true)
  })

  it('attaches to a toggle as a whole and to blocks inside it, not to its title or wrapper', () => {
    const s = scores('<details><summary>Title</summary>\n\nInside.\n\n</details>')
    expect(s.details).toEqual([0])
    expect(s.detailsSummary.every((score) => score >= 1000)).toBe(true)
    expect(s.detailsContent.every((score) => score >= 1000)).toBe(true)
    expect(s.paragraph).toEqual([0]) // the line inside
  })

  it('still attaches to a paragraph that is not inside a cell', () => {
    const s = scores('Before\n\n| A |\n| --- |\n| 1 |\n\nAfter')
    const free = (s.paragraph ?? []).filter((score) => score === 0)
    expect(free).toHaveLength(2) // Before and After
  })
})
