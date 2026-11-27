import { useParams } from 'react-router-dom'
import { findNote } from '../lib/tree'
import { useVaultStore } from '../store/vaultStore'

/** Placeholder for the note and diagram pages, which come with the notes and diagrams plans. */
export function ItemPage({ type }: { type: 'note' | 'diagram' }): React.JSX.Element {
  const { id = '' } = useParams()
  const tree = useVaultStore((s) => s.tree)
  const title =
    type === 'note'
      ? findNote(tree?.notes ?? [], id)?.title
      : tree?.diagrams.find((d) => d.id === id)?.title
  return (
    <div className="mx-auto max-w-5xl px-24 py-14">
      <h1 className="text-3xl font-semibold">{title ?? (tree ? 'Not found' : '')}</h1>
      <p className="mt-1 text-neutral-500">
        {type === 'note' ? 'Note' : 'Diagram'} page coming in a later milestone.
      </p>
    </div>
  )
}
