import type { Editor } from '@tiptap/core'

const MIME_EXTENSION: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg'
}

/** True for a file the note can take as an image (by type, or by name when the type is blank). */
export function isImageFile(file: File): boolean {
  if (file.type) return file.type in MIME_EXTENSION
  return /\.(png|jpe?g|gif|webp|svg)$/i.test(file.name)
}

/** Copies the file into the note's files/ folder. Resolves with the relative path for the Markdown. */
export async function uploadImage(noteId: string, file: File): Promise<string> {
  const hasExtension = /\.(png|jpe?g|gif|webp|svg)$/i.test(file.name)
  const ext = MIME_EXTENSION[file.type] ?? 'png'
  const name = hasExtension ? file.name : `image.${ext}`
  return window.api.note.addImage(noteId, new Uint8Array(await file.arrayBuffer()), name)
}

/** Uploads each image file and inserts it as a block at `pos` (or at the selection). */
export async function insertImageFiles(
  editor: Editor,
  noteId: string,
  files: File[],
  pos?: number
): Promise<void> {
  for (const file of files) {
    try {
      const src = await uploadImage(noteId, file)
      const alt = file.name.replace(/\.[^.]+$/, '')
      // The empty paragraph after the image takes the cursor, so the next paste or typing goes
      // below the image instead of replacing it.
      const content = [{ type: 'image', attrs: { src, alt } }, { type: 'paragraph' }]
      const chain = editor.chain().focus()
      if (pos === undefined) chain.insertContent(content).run()
      else chain.insertContentAt(pos, content).run()
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'The image could not be added.')
    }
  }
}

/** Opens the native file picker and inserts the chosen images at the selection. */
export function pickAndInsertImages(editor: Editor, noteId: string): void {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = Object.keys(MIME_EXTENSION).join(',')
  input.multiple = true
  input.onchange = () => {
    const files = Array.from(input.files ?? []).filter(isImageFile)
    if (files.length > 0) void insertImageFiles(editor, noteId, files)
  }
  input.click()
}
