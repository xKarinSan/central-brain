# Plan 13: an MCP server so the user's own Claude can work with Central Brain

**Status: built (D49).** Checked in the running app with an MCP client; not yet tried from Claude Code or Claude Desktop, and `export_item` not through its Save As dialog.

As built, differing from the design below:

- `confirm.ts` became `bridge.ts`, which also **holds** open notes (saved and locked) while a tool writes them. This answers open question 3: the editor did not reload on outside changes and would have overwritten the tool.
- `mermaidScene.ts` became `render.ts` plus the `/mcp-render` page, which also draws PNG and JPEG.
- The server sends instructions on connect, so Claude searches the vault without asking first.
- The converter is version 3.x. The 2.x bundled with Excalidraw failed on subgraphs.
- The server reads the open vault on each call, so it needs no restart when the vault changes.
- Open questions 1 and 2: the app has to be open, and only local clients are supported.
- A confirmation waits 50 s; the 60 s client limit it stays under comes from user reports, not documentation.

## Context

The idea: let a user drive their notes from Claude (chat, tool calls, web search) without Central Brain shipping its own chat or agent loop. Central Brain becomes an **MCP server**; the user's own Claude (Claude Code, Claude Desktop or claude.ai) connects to it and calls its tools. Claude is the chat and the harness. Central Brain is the vault, the editor and the tools.

### Why MCP and not a built-in chat on a Claude subscription

Based on Anthropic's [Claude Code legal and compliance page](https://code.claude.com/docs/en/legal-and-compliance) (no update date; this is not legal advice):

- A signed-in user running the **unmodified** Claude Code binary on their own subscription is permitted. An app that puts its **own chat UI** in front of Claude, using the user's subscription, is a grey area leaning toward not allowed: products built on Claude are pointed at API keys.
- With MCP the user signs in to Anthropic's own app, so Central Brain never launches Claude, never sees a token and never shows a "Log in with Claude" screen. The usage is the user's own, in Anthropic's own UI.
- The API-key route (own chat UI, bring-your-own key or a metered plan) is the fallback if an integrated chat is wanted later. It costs per token, so heavy use is dearer than a subscription; prompt caching, a smaller model for search and summaries, and lean tool results are the levers.
- If a subscription-backed chat inside Central Brain is ever wanted, get written confirmation from Anthropic first.

## Design

### Where it runs: inside the Electron main process

A local HTTP server in the main process, next to the Chrome handoff server (`src/main/browser/handoffServer.ts`), on `127.0.0.1` only. Reasons it is not a standalone stdio process:

1. **Diagram conversion needs a DOM.** Excalidraw's Mermaid converter renders the Mermaid to SVG first, which needs a browser. Electron has one (a hidden window); a plain Node process would need a shim or headless browser. **To confirm against the converter's docs before building step 4.**
2. **One writer.** `VaultService.runExclusive` is an in-process lock and the index is held in memory. A second process writing the same vault would bypass the lock and need its own watcher. In-process, the tools call the same service instances the UI uses (`NoteService`, `SearchService`, ...), so the open editor sees changes through the existing `vault:changed` path.
3. Cost: it only works while the app is open. Accepted for now.

Transport is MCP **Streamable HTTP** (`@modelcontextprotocol/sdk`, a new dependency), so the user adds it with `claude mcp add --transport http central-brain http://127.0.0.1:<port>/mcp --header "Authorization: Bearer <token>"`.

### Safety

- **Off by default.** A switch in Settings turns the server on; it shows the address and a copyable token.
- **Bearer token** on every request (random, stored in the app settings file, regenerable). `Host` and `Origin` are checked so a web page cannot reach it by DNS rebinding.
- Bound to `127.0.0.1`; no CORS headers.
- **Tool input is untrusted.** Every argument is validated (ids against the index, sizes capped) before a service is called. Paths never appear in tool input or output, only ids (same rule as the renderer).
- **No purge.** Tools can trash and restore, never delete from disk. Trash is recoverable (D9).
- **Delete and update need the user's confirmation inside Central Brain** (see Confirmation below). Claude's own tool-approval prompt is not relied on, because the user can set a tool to always allow.
- Note and web text coming back through Claude can contain instructions; tools never act on text found inside notes.
- Write tools stamp nothing special: a note changed by Claude is an ordinary edit.

### Confirmation

`trash_item` and `update_note` change nothing until the user approves in an app dialog.

- The dialog names the item. For `trash_item` it lists what the cascade takes with it; for `update_note` it shows the text (and title) before and after.
- Cancel is the default. Cancel, closing the dialog or no answer within a time limit refuses the call, and the tool says so to Claude. The limit must be shorter than the client's tool timeout (**to confirm**).
- The vault lock is not held while the dialog is open. After approval the tool checks the item again and refuses if it changed in the meantime.
- `append_to_note` and `insert_diagram_in_note` only add to a note, so they do not ask.

### Tools

CRUD over the vault, plus search. Names are `snake_case`; every tool takes and returns ids, titles and Markdown, never file paths.

| Tool                     | Does                                                                                                                                                                                                                                          | Backed by                                                              |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `search`                 | `query`, optional `limit`. Notes, diagrams and projects with a snippet and the location.                                                                                                                                                      | `SearchService.search`                                                 |
| `list_items`             | The tree: notes (with child ids), projects and their diagrams, or one `parent_id`'s children. Optional `type`.                                                                                                                                | `VaultService.getTree`                                                 |
| `list_recent`            | Recently updated items.                                                                                                                                                                                                                       | `VaultService.getHome`                                                 |
| `get_note`               | `id` -> title, Markdown, parent, child ids, and the diagrams it refers to (`diagram:<uuid>` links).                                                                                                                                           | `NoteService.read`                                                     |
| `create_note`            | `title`, `markdown`, optional `parent_id`. Returns the id. Title collisions follow the usual `untitled (n)` rule only when no title is given.                                                                                                 | `VaultService.createItem`, `NoteService.save`                          |
| `update_note`            | `id`, `markdown`, optional `title`. Replaces the body, after confirmation.                                                                                                                                                                    | `NoteService.save`                                                     |
| `append_to_note`         | `id`, `markdown`. Reads, appends, saves, under the vault lock so it never loses an open edit's autosave.                                                                                                                                      | `NoteService.read` + `save`                                            |
| `get_diagram`            | `id` -> name, project, and a **text summary** of the scene (shape types, labels, connections), not the raw JSON.                                                                                                                              | `DiagramService.read`, `SearchService.diagramText` as a starting point |
| `preview_diagram`        | `mermaid` -> converts it and returns OK (with counts of nodes and edges) or the parse error. Writes nothing.                                                                                                                                  | the converter (below)                                                  |
| `create_diagram`         | `name`, `mermaid`, optional `project_id`. Converts and writes a new diagram. Returns the id. A diagram with no project gets one named after it (D33).                                                                                         | the converter + `DiagramService.importScene`                           |
| `insert_diagram_in_note` | `note_id`, `diagram_id`. Appends `[Title](diagram:<uuid>)` as its own paragraph (D48).                                                                                                                                                        | `NoteService.read` + `save`                                            |
| `move_item`              | `id`, `parent_id` (or null for top level).                                                                                                                                                                                                    | `VaultOperations.move`                                                 |
| `duplicate_item`         | `id`.                                                                                                                                                                                                                                         | `VaultOperations.duplicate`                                            |
| `trash_item`             | `id`. Soft delete with cascade, after confirmation.                                                                                                                                                                                           | `TrashService.trash`                                                   |
| `restore_item`           | `id`.                                                                                                                                                                                                                                         | `TrashService.restore`                                                 |
| `list_archived`          | Items in the trash.                                                                                                                                                                                                                           | `TrashService.listArchived`                                            |
| `export_item`            | `id`, `format`. Notes: `md`, `pdf`, `pdf-zip` (with child pages). Diagrams: `excalidraw`, `png`, `jpeg`. Diagram projects: `pdf`. The user picks the place in the Save As dialog; returns the file name only, or that it was cancelled (D22). | the export code in `src/main/ipc/export.ts`                            |

No tool is needed to summarise: Claude reads with `get_note` and writes with `append_to_note` or `update_note`. Exporting to Notion is Claude's job, through the user's Notion connector (images and diagrams may not carry over; to test).

Deliberately not exposed in the first version: `purge`, Mermaid export of diagrams, the browser and clip features (they depend on Electron webviews), comments, bookmarks, direct editing of an existing diagram's shapes.

Tool descriptions are the product here: each states what the id refers to, what is returned and what is not changed. Plan to tune them by trying them in Claude.

### Diagram creation

Claude writes the Mermaid itself (no generator tool). One call, `create_diagram`, converts and writes:

1. The server parses and renders the Mermaid, and converts it with `@excalidraw/mermaid-to-excalidraw` (new dependency) into Excalidraw elements, then `convertToExcalidrawElements`, inside a hidden window that has `mermaid` and a DOM.
2. The result is wrapped as a normal `.excalidraw` scene and written with `DiagramService.importScene(json, name, projectId)`, which makes a new uuid and keeps the scene valid for any Excalidraw (D6, D13).
3. `preview_diagram` runs steps 1 only, so Claude can see a Mermaid syntax error and fix it before anything is written. A failed `create_diagram` writes nothing.

Known limits: flowcharts convert well; some Mermaid diagram types come out as an image or do not convert, and the tool returns that as an error. A simpler path that needs no tool: Claude writes a `mermaid` block inside a note, which `mermaidRender.ts` already draws.

### Keeping the UI honest

- A write through a tool goes through the same services, so the index, the watcher and `vault:changed` behave as for any edit.
- If the user has the note open while a tool saves it, the editor reloads from disk (the same path as an outside edit). Check what the editor does today when the file changes under an unsaved edit; if it can overwrite the tool's change, the tool must refuse or the editor must merge. **Open question 3.**
- `export_item` needs work beyond wiring: PNG is drawn by the diagram page today, so a tool needs the hidden window to draw it, and JPEG is a new format.
- The sandbox build does not get the server (no Node, no localhost).

## Files

**New:** `src/main/mcp/server.ts` (HTTP, auth, Host/Origin checks, lifecycle), `src/main/mcp/tools.ts` (the table above, one function per tool, with input schemas), `src/main/mcp/mermaidScene.ts` (hidden-window conversion), `src/main/mcp/confirm.ts` (ask the user and wait) with tests next to each, a confirmation dialog in the renderer, a small `McpSettings` section in Settings.

**Changed:** `src/main/ipc/export.ts` and `src/shared/api.ts` (export callable by the server, JPEG format, the confirmation channel), `src/main/ipc/vault.ts` (the server needs the live service instances; restart it when the vault changes), `src/main/services/settings.ts` (enabled flag, port, token), `package.json` (`@modelcontextprotocol/sdk`, `@excalidraw/mermaid-to-excalidraw`), `docs/architecture.md` and `docs/key-processes.md` once built.

## Build order

1. Server skeleton: off by default, token, Host/Origin checks, `list_items` and `get_note` only. Connect Claude Code to it and check the round trip.
2. Read tools: `search`, `list_recent`, `list_archived`, `get_diagram` (text summary).
3. Note writes: `create_note`, `update_note`, `append_to_note`, with the confirmation dialog and the open-editor case settled.
4. Diagrams: confirm the converter runs in a hidden window, then `preview_diagram`, `create_diagram`, `insert_diagram_in_note`.
5. Structure: `move_item`, `duplicate_item`, `trash_item` (with confirmation), `restore_item`.
6. Export: `export_item`, including JPEG.
7. Settings UI, docs, tests (tool input validation, auth failures, rebinding rejection, vault-lock behaviour).

## Open questions

1. Is a server that only works while the app is open acceptable, or is a headless mode needed (it would force the diagram conversion and the vault lock to be solved outside Electron)?
2. Should claude.ai (web) connectors be supported? They need a public HTTPS endpoint, which this local design does not give; Claude Code and Claude Desktop (local) are the targets.
3. What the editor does when a note is saved by a tool while it holds unsaved edits.
4. Does the converter run reliably in a hidden Electron window (fonts, sizing of text boxes), and which Mermaid types should be advertised in the tool description?
