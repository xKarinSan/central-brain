import { useVaultStore } from '../store/vaultStore'
import { StarIcon } from './Icons'

/** The star in a page's top bar: adds the note or diagram to the sidebar's Bookmarks, or removes it. */
export function BookmarkButton({
  id,
  className = ''
}: {
  id: string
  className?: string
}): React.JSX.Element {
  const bookmarked = useVaultStore((s) => s.bookmarks.includes(id))
  const toggle = useVaultStore((s) => s.toggleBookmark)
  const label = bookmarked ? 'Remove bookmark' : 'Bookmark'
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={bookmarked}
      title={label}
      onClick={() => void toggle(id)}
      className={`flex items-center gap-1.5 ${bookmarked ? 'text-amber-500' : ''} ${className}`}
    >
      <StarIcon filled={bookmarked} /> {bookmarked ? 'Bookmarked' : 'Bookmark'}
    </button>
  )
}
