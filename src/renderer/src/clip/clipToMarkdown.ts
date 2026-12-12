import { Editor } from '@tiptap/core'
import { baseExtensions } from '../editor/extensions'
import { prepareClipHtml, type ClipImages, type ClipSource } from './clipHtml'

/**
 * The note Markdown for captured or pasted web content: the HTML is prepared (clipHtml.ts) and run
 * through a hidden editor with the notes' own schema, so the result is what pasting it into a note
 * would have made, and nothing the schema cannot hold gets through. `html` is the same content as
 * HTML for other apps (stored images are left out, since only the vault can show them).
 */
export function clipToContent(
  html: string,
  source: ClipSource,
  images: ClipImages
): { markdown: string; html: string } {
  const editor = new Editor({
    extensions: baseExtensions(),
    content: prepareClipHtml(html, source, images)
  })
  try {
    const storage = editor.storage as unknown as { markdown: { getMarkdown: () => string } }
    return {
      markdown: storage.markdown.getMarkdown().trim(),
      html: editor.getHTML().replace(/<img[^>]*src="files\/[^"]*"[^>]*>/g, '')
    }
  } finally {
    editor.destroy()
  }
}

export function clipToMarkdown(html: string, source: ClipSource, images: ClipImages): string {
  return clipToContent(html, source, images).markdown
}

/** The images of a desktop capture, in the form the pre-pass wants. */
export function imagesOfCapture(
  captured: Record<string, { path: string | null; url: string }>
): ClipImages {
  const paths = new Map<string, string | null>()
  const urls = new Map<string, string>()
  for (const [key, { path, url }] of Object.entries(captured)) {
    paths.set(`cbclip:${key}`, path)
    if (url) urls.set(`cbclip:${key}`, url)
  }
  return { paths, urls }
}
