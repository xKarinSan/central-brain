import { useEffect, useState } from 'react'
import type { ItemType } from '@shared/api'
import { itemLink } from '@shared/itemLink'
import { isSandbox } from '../lib/sandbox'
import { CheckIcon, LinkIcon } from './Icons'

/**
 * Copies the item's link for Claude (plan 14). The web sandbox has no MCP server to read it, so
 * there is no button there.
 */
export function CopyLinkButton({
  type,
  id,
  className = '',
  labelClassName = '',
  icon = true
}: {
  type: ItemType
  id: string
  className?: string
  /** Classes for the text beside the icon, so a narrow page can show the icon alone. */
  labelClassName?: string
  icon?: boolean
}): React.JSX.Element | null {
  const [result, setResult] = useState<'Copied' | 'Could not copy' | null>(null)

  useEffect(() => {
    if (!result) return
    const timer = setTimeout(() => setResult(null), 2000)
    return () => clearTimeout(timer)
  }, [result])

  if (isSandbox) return null
  const label = result ?? 'Copy link'
  return (
    <button
      type="button"
      aria-label={label}
      title="Copy a link that Claude can read"
      onClick={() =>
        void navigator.clipboard.writeText(itemLink(type, id)).then(
          () => setResult('Copied'),
          () => setResult('Could not copy')
        )
      }
      className={`flex items-center gap-1.5 ${className}`}
    >
      {icon && (result === 'Copied' ? <CheckIcon /> : <LinkIcon />)}
      <span className={labelClassName} aria-live="polite">
        {label}
      </span>
    </button>
  )
}
