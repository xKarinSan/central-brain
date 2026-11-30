import { createContext, useContext, useEffect, useState } from 'react'
import { useItemActions } from '../hooks/useItemActions'
import { moveChoices, type DragItem } from '../lib/move'
import { useVaultStore } from '../store/vaultStore'

interface MoveRequest {
  item: DragItem
  title: string
}

const MoveDialogContext = createContext<(item: DragItem, title: string) => void>(() => {})

/** Lets any row ask for the "Move to" dialog. Render it once around the sidebar. */
export function MoveDialogProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [request, setRequest] = useState<MoveRequest | null>(null)
  return (
    <MoveDialogContext.Provider value={(item, title) => setRequest({ item, title })}>
      {children}
      {request && <MoveDialog request={request} onClose={() => setRequest(null)} />}
    </MoveDialogContext.Provider>
  )
}

export const useMoveDialog = (): ((item: DragItem, title: string) => void) =>
  useContext(MoveDialogContext)

function MoveDialog({
  request,
  onClose
}: {
  request: MoveRequest
  onClose: () => void
}): React.JSX.Element {
  const tree = useVaultStore((s) => s.tree)
  const { move } = useItemActions()
  const choices = tree ? moveChoices(tree, request.item) : []

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Move ${request.title}`}
        className="flex max-h-[70vh] w-full max-w-sm flex-col rounded-xl border border-neutral-200 bg-white p-4 shadow-xl"
      >
        <h2 className="truncate text-base font-semibold text-neutral-900">
          Move “{request.title}” to
        </h2>
        {choices.length === 0 ? (
          <p className="mt-3 text-sm text-neutral-500">There is nowhere else to move it.</p>
        ) : (
          <ul className="mt-3 min-h-0 flex-1 overflow-y-auto">
            {choices.map((choice) => (
              <li key={choice.target.kind + ('id' in choice.target ? choice.target.id : '')}>
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    void move(request.item, choice.target)
                  }}
                  style={{ paddingLeft: 8 + choice.depth * 16 }}
                  className="w-full truncate rounded-md py-1.5 pr-2 text-left text-sm hover:bg-neutral-100"
                >
                  {choice.label}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-neutral-200 px-4 py-1.5 text-sm hover:bg-neutral-50"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
