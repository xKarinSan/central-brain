import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react'
import { useNavigate } from 'react-router-dom'
import { FileIcon } from '../components/Icons'
import { useNewTabLinkProps } from '../hooks/useTabs'
import { findNote } from '../lib/tree'
import { useVaultStore } from '../store/vaultStore'

/**
 * One child page row. The title comes from the live tree, so a rename shows up at once. A child
 * that is not in the tree (trashed) is hidden but stays in the document, so restoring brings the
 * row back. Click the title to open; click elsewhere on the row to select it.
 */
export function ChildPageRow({ node, selected }: NodeViewProps): React.JSX.Element {
  const navigate = useNavigate()
  const linkProps = useNewTabLinkProps()
  const tree = useVaultStore((s) => s.tree)
  const id = node.attrs.id as string
  const live = tree ? findNote(tree.notes, id) : null
  if (tree && !live) return <NodeViewWrapper className="hidden" />

  const title = live?.title || (node.attrs.title as string) || 'Untitled'
  return (
    <NodeViewWrapper
      className={`flex items-center gap-3 rounded-md border px-3 py-1.5 ${
        selected ? 'border-blue-300 bg-blue-50' : 'border-transparent'
      }`}
      data-child-page={id}
    >
      <FileIcon className="shrink-0 text-neutral-600" />
      <a
        href={`#/note/${id}`}
        className="underline decoration-neutral-300 underline-offset-4"
        {...linkProps(`/note/${id}`)}
        onClick={(e) => {
          e.preventDefault()
          if (e.ctrlKey || e.metaKey) linkProps(`/note/${id}`).onClick(e)
          else navigate(`/note/${id}`)
        }}
      >
        {title}
      </a>
      {selected && (
        <span className="ml-auto text-xs text-blue-700" contentEditable={false}>
          Selected · Backspace moves it and its sub-pages to trash
        </span>
      )}
    </NodeViewWrapper>
  )
}
