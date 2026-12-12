import { CLIP_MARKER_ATTR, type Clip } from '@shared/api'
import { useVaultStore } from '../store/vaultStore'
import { clipToContent, imagesOfCapture } from './clipToMarkdown'

/** The clip this window last put on the clipboard, so a paste can tell it is the same one. */
let lastCopied: Clip | null = null
export const lastCopiedClip = (): Clip | null => lastCopied

export interface ClipResult {
  clip: Clip
  /** The clip as HTML for other apps. */
  html: string
}

/** Reads the selection of a browser tab's page into the clip (images stored, Markdown saved). */
export async function captureSelection(guestId: number): Promise<ClipResult> {
  const capture = await window.api.browser.capture(guestId)
  const { markdown, html } = clipToContent(
    capture.html,
    { title: capture.title, url: capture.url },
    imagesOfCapture(capture.images)
  )
  const clip = await window.api.clip.save({
    markdown,
    title: capture.title,
    sourceUrl: capture.url
  })
  return { clip, html }
}

/**
 * Puts the clip on the system clipboard as HTML (marked with the clip's id) and as Markdown text.
 * Pasting into a note then takes the clip itself, with its images; other apps get the text.
 */
export async function copyClip({ clip, html }: ClipResult): Promise<void> {
  const marked = `<div ${CLIP_MARKER_ATTR}="${clip.id}">${html}</div>`
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([marked], { type: 'text/html' }),
        'text/plain': new Blob([clip.markdown], { type: 'text/plain' })
      })
    ])
  } catch {
    await navigator.clipboard.writeText(clip.markdown)
  }
  lastCopied = clip
}

/** Makes a top-level note from the clip and refreshes the sidebar. Resolves with the note's id. */
export async function writeClipToNewPage(): Promise<string> {
  const id = await window.api.clip.createNote()
  await useVaultStore.getState().refresh()
  return id
}

export function errorText(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : ''
  // Electron prefixes a rejected IPC call: "Error invoking remote method '...': Error: <message>"
  const message = raw.replace(/^Error invoking remote method '[^']*': (Error: )?/, '').trim()
  return message || fallback
}
