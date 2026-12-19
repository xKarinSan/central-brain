import { useEffect, useState } from 'react'
import { renderSceneSvg } from '../diagram/renderScene'
import { findProject } from '../lib/tree'
import { useVaultStore } from '../store/vaultStore'

/** What a diagram block shows, found from the live tree and the diagram's own files. */
export type DiagramPreview =
  | { status: 'loading' }
  | { status: 'live'; title: string; project: string | null; svg: string | null }
  | { status: 'trashed'; title: string }
  | { status: 'missing' }

/**
 * The state of the diagram a block refers to. A live diagram comes with its cached thumbnail (or a
 * drawing of the scene when there is none). One that is not in the tree is either in the trash or
 * gone. It is read again when the window gets focus back, so an edit made in the diagram's own
 * tab shows when the user returns.
 */
export function useDiagramPreview(id: string): DiagramPreview {
  const tree = useVaultStore((s) => s.tree)
  const [loaded, setLoaded] = useState<{ id: string; preview: DiagramPreview } | null>(null)
  const [stamp, setStamp] = useState(0)

  const live = tree ? (tree.diagrams.find((d) => d.id === id) ?? null) : null
  const known = tree !== null
  const liveTitle = live?.title ?? null
  const project =
    live?.projectId && tree ? (findProject(tree.projects, live.projectId)?.title ?? null) : null

  useEffect(() => {
    const again = (): void => setStamp((n) => n + 1)
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [])

  useEffect(() => {
    if (!known) return
    let current = true
    const done = (preview: DiagramPreview): void => {
      if (current) setLoaded({ id, preview })
    }
    if (liveTitle !== null) {
      void (async () => {
        let svg: string | null = null
        try {
          svg = await window.api.diagram.thumbnail(id)
          if (!svg) svg = await renderSceneSvg((await window.api.diagram.read(id)).json)
        } catch {
          // no picture: the card shows an icon
        }
        done({ status: 'live', title: liveTitle, project, svg })
      })()
    } else {
      window.api.diagram
        .read(id)
        .then((d) => done(d.deleted ? { status: 'trashed', title: d.name } : { status: 'missing' }))
        .catch(() => done({ status: 'missing' }))
    }
    return () => {
      current = false
    }
  }, [id, known, liveTitle, project, stamp])

  return loaded?.id === id ? loaded.preview : { status: 'loading' }
}
