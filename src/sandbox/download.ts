/** Hands a file to the visitor through the browser's download, as the app's Save As does on disk. */
export function downloadFile(fileName: string, data: Uint8Array | string, mime: string): void {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: mime }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
  // Long enough for the browser to have started the download.
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
