import { useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useVaultStore } from '../store/vaultStore'

export const MAX_DESCRIPTION = 5000

/**
 * Asks for a project's name (required) and description (optional), creates it, and opens it.
 * `parentId` makes it a sub-project of that project.
 */
export function NewProjectDialog({
  parentId,
  onClose
}: {
  parentId?: string
  onClose: () => void
}): React.JSX.Element {
  const navigate = useNavigate()
  const createItem = useVaultStore((s) => s.createItem)
  const refresh = useVaultStore((s) => s.refresh)
  const titleId = useId()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nameInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    nameInput.current?.focus()
    return () => previous?.focus?.()
  }, [])

  const create = async (): Promise<void> => {
    if (name.trim() === '') {
      setError('Give the project a name.')
      nameInput.current?.focus()
      return
    }
    setBusy(true)
    try {
      const id = await createItem('project', parentId)
      await window.api.project.update(id, { name: name.trim(), description })
      await refresh()
      onClose()
      navigate(`/project/${id}`)
    } catch {
      setError('The project could not be created.')
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        onSubmit={(e) => {
          e.preventDefault()
          void create()
        }}
        className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-5 shadow-xl"
      >
        <h2 id={titleId} className="text-base font-semibold text-neutral-900">
          {parentId ? 'New sub-project' : 'New project'}
        </h2>
        <p className="mt-1 text-sm text-neutral-500">A project groups related diagrams.</p>

        <label className="mt-4 block text-sm font-medium text-neutral-800">
          Name
          <input
            ref={nameInput}
            value={name}
            maxLength={120}
            aria-invalid={!!error && name.trim() === ''}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
            className="mt-1 w-full rounded-md border border-neutral-300 px-3 py-2 text-sm font-normal outline-none focus:border-violet-400"
          />
        </label>

        <label className="mt-3 block text-sm font-medium text-neutral-800">
          Description <span className="font-normal text-neutral-500">(optional)</span>
          <textarea
            value={description}
            maxLength={MAX_DESCRIPTION}
            rows={4}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 w-full resize-y rounded-md border border-neutral-300 px-3 py-2 text-sm font-normal outline-none focus:border-violet-400"
          />
        </label>

        {error && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {error}
          </p>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-neutral-200 px-4 py-2 text-sm hover:bg-neutral-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
          >
            Create project
          </button>
        </div>
      </form>
    </div>
  )
}
