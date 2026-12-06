import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { seekVideo } from './videoPlayer'
import { parseYouTube } from './videoUrl'

/**
 * Sends a video on the page to the time in a YouTube link. True when one was found and moved, false
 * when the link is not a YouTube one or no video block on the page shows that video.
 */
export function seekFromLink(href: string, from: HTMLElement): boolean {
  const ref = parseYouTube(href)
  return ref ? seekVideo(ref.id, ref.start, from) : false
}

/**
 * A click on a timestamp link (`[12:34](https://youtu.be/ID?t=754)`) moves the video block of that
 * video to that time instead of opening YouTube. A link to a video that is not on the page, or any
 * other link, behaves as before, and so does Ctrl or Cmd with the click. The text is still reached
 * with the keyboard, and the link popover still offers Open, Edit and Remove.
 */
export const VideoSeek = Extension.create({
  name: 'videoSeek',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleClick: (_view, _pos, event) => {
            if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return false
            const link = (event.target as HTMLElement | null)?.closest('a')
            const href = link?.getAttribute('href')
            if (!link || !href || !seekFromLink(href, link)) return false
            event.preventDefault()
            return true
          }
        }
      })
    ]
  }
})
