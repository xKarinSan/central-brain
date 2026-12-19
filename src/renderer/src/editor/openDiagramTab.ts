import { useCallback } from 'react'
import { useTabActions } from '../hooks/useTabs'
import { useTabsStore } from '../store/tabsStore'

/**
 * Opens a diagram for editing in its own tab, or shows the tab it is already open in. This is the
 * only way to edit a diagram from a note: the block in the page is read-only.
 */
export function useEditDiagram(): (id: string) => void {
  const tabs = useTabActions()
  return useCallback(
    (id) => {
      const path = `/diagram/${id}`
      const open = useTabsStore.getState().tabs.find((t) => t.path === path)
      if (open) tabs.activate(open.id)
      else tabs.openInNewTab(path)
    },
    [tabs]
  )
}
