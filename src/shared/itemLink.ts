/**
 * The text that names one item for Claude (plan 14): `central-brain#<type>#<uuid>`. The app writes
 * it and the MCP server reads it. It is not a URL.
 */
import type { ItemType } from './api'

const PREFIX = 'central-brain'
const LINK = new RegExp(`^${PREFIX}#(note|diagram|project)s#([0-9a-fA-F-]{36})$`)

export const itemLink = (type: ItemType, id: string): string => `${PREFIX}#${type}s#${id}`

/** Whether the text was meant as a link, well formed or not. */
export const looksLikeItemLink = (text: string): boolean =>
  text.trim().toLowerCase().startsWith(PREFIX)

/** Null when the text is not exactly a link. Surrounding spaces are ignored. */
export function parseItemLink(text: string): { type: ItemType; id: string } | null {
  const found = LINK.exec(text.trim())
  return found ? { type: found[1] as ItemType, id: found[2] } : null
}
