/** Types shared by the MCP server (plan 13) in main and the parts of it that live in the page. */

export interface McpStatus {
  enabled: boolean
  running: boolean
  /** The address a client connects to, e.g. http://127.0.0.1:41714/mcp. */
  url: string
  /** The bearer token; empty until the server was first turned on. */
  token: string
  /** Why the server is not running although it is enabled, or empty. */
  error: string
}

/** What the user is asked to approve before a tool deletes or replaces something. */
export type McpConfirm =
  | {
      action: 'update'
      title: string
      nextTitle: string
      before: string
      after: string
    }
  | {
      action: 'trash'
      title: string
      kind: 'note' | 'diagram' | 'project'
      /** Titles of what goes to the trash with it. */
      also: string[]
    }

/** Sent from main to the page. A request with a `requestId` is answered with `mcp.reply`. */
export type McpEvent =
  | { type: 'confirm'; requestId: string; confirm: McpConfirm }
  | { type: 'confirm-cancel'; requestId: string }
  /** Save what is unsaved in these notes and stop editing them until `release`. */
  | { type: 'hold'; requestId: string; noteIds: string[] }
  | { type: 'release'; noteIds: string[]; changed: boolean }
  /** These items went to the trash: close their tabs. */
  | { type: 'trashed'; items: { id: string; kind: 'note' | 'diagram' | 'project' }[] }
