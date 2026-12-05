import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import type { ItemType } from '@shared/api'
import { useVaultStore } from '../store/vaultStore'

/** Creates an untitled note or diagram, then opens its page. */
export function useCreateAndOpen(): (type: ItemType, parentId?: string) => Promise<void> {
  const navigate = useNavigate()
  const createItem = useVaultStore((s) => s.createItem)
  return useCallback(
    async (type, parentId) => {
      const id = await createItem(type, parentId)
      // `fresh` lets the new page show at once, without waiting to read what it knows is empty.
      navigate(`/${type}/${id}`, { state: { fresh: true } })
    },
    [createItem, navigate]
  )
}
