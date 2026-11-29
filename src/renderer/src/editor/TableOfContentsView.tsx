import { NodeViewWrapper, useEditorState, type NodeViewProps } from '@tiptap/react'
import { collectHeadings } from './toc'

/**
 * The table of contents block (design 02): a live list of the page's H1 to H3 headings, indented by
 * level. Clicking an entry scrolls to that heading. The list follows the page as it is edited.
 */
export function TableOfContentsView({ editor, selected }: NodeViewProps): React.JSX.Element {
  const entries = useEditorState({
    editor,
    selector: ({ editor: e }) => collectHeadings(e.state.doc)
  })

  const goTo = (pos: number): void => {
    const dom = editor.view.nodeDOM(pos)
    if (dom instanceof HTMLElement) dom.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <NodeViewWrapper
      data-toc
      className={`rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 ${selected ? 'ring-2 ring-blue-300' : ''}`}
    >
      <div className="mb-1 text-xs font-semibold tracking-wide text-neutral-500 uppercase">
        Contents
      </div>
      {entries.length === 0 ? (
        <div className="text-sm text-neutral-500">Add headings and they will be listed here.</div>
      ) : (
        <ul className="m-0 list-none p-0">
          {entries.map((entry) => (
            <li key={entry.pos} style={{ paddingLeft: (entry.level - 1) * 16 }} className="m-0">
              <a
                href={`#${entry.pos}`}
                onClick={(e) => {
                  e.preventDefault()
                  goTo(entry.pos)
                }}
                className="text-[15px] leading-7 text-neutral-700 no-underline hover:text-blue-600 hover:underline"
              >
                {entry.text}
              </a>
            </li>
          ))}
        </ul>
      )}
    </NodeViewWrapper>
  )
}
