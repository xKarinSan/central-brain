# Decisions

Running log of product and technical decisions. Newest entries go at the bottom of each section.

## Scope

| # | Date | Decision | Why |
|---|---|---|---|
| D1 | 2026-11-28 | Current focus is the UI only. The AI agent harness (FlightLLM, URL ingestion, search/chat, browser sandbox) is out of scope until the UI is in place. | Get the notes and diagram experience right first. |
| D2 | 2026-11-28 | Plans are split into three docs: Foundations (home + folders), Notes, Diagrams. They live in `docs/plans/` and are filed under `backlog/` until work starts. | Matches the three areas of the Frontend spec. |

## Stack

| # | Date | Decision | Why |
|---|---|---|---|
| D3 | 2026-11-28 | Electron with electron-vite. | Faster development; performance is not the top priority at this stage (Frontend spec). |
| D4 | 2026-11-28 | Renderer: React 18, TypeScript (strict), Tailwind, Zustand. | Best ecosystem fit for Excalidraw and block editors. |
| D5 | 2026-11-28 | Notes editor: TipTap. | Headless, so it can match the custom UI in the designs; Markdown round-trip via `tiptap-markdown`. |
| D6 | 2026-11-28 | Diagrams: embed the official `@excalidraw/excalidraw`, restyled to match design 03. | Native `.excalidraw` schema and built-in PNG export. |

## Storage

| # | Date | Decision | Why |
|---|---|---|---|
| D7 | 2026-11-28 | Notes are Markdown (`main.md`) in a UUID folder; child pages nest as UUID subfolders; images go in `files/`. Diagrams are a UUID folder with `main.excalidraw` and `metadata.json` (see D15). | Stored locally and readable without the app. |
| D8 | 2026-11-28 | `index.json` is a cache. Files on disk are the source of truth and the index is rebuilt at startup if missing or stale. | Robust against outside edits. |
| D9 | 2026-11-28 | Soft-deleted items keep their files (including images); only hard delete removes them from disk. | Allows restoration. |

## Behaviour

| # | Date | Decision | Why |
|---|---|---|---|
| D10 | 2026-11-28 | "Creates a new page in the same markdown file" means creating a child page. | Clarified by the user. |
| D11 | 2026-11-28 | The diagram creation flow uses **New diagram**, not "New notes". | Clarified by the user; matches the designs. |
| D12 | 2026-11-28 | Trashing the current page redirects to its direct parent; if there is no parent, to Home. | Clarified by the user. |
| D13 | 2026-11-28 | Diagram text styling is native Excalidraw only (font family, size, alignment). The B/I/S/U row in design 03 is a known gap, not a v1 task. | Clarified by the user. |
| D14 | 2026-11-28 | Restoring a trashed parent also restores all its children and descendants. Descendants trashed with a parent are not listed separately in Archived. | Clarified by the user. |
| D15 | 2026-11-28 | Each diagram is `diagrams/<uuid>/main.excalidraw` plus `metadata.json` with `name`, `isDeleted`, `lastModified`, `deletedDate`. Supersedes the single `<uuid>.excalidraw` file and the index-only deleted state. | Keeps the scene file schema-pure while making the index fully rebuildable, and lets the title differ from the id. |
| D16 | 2026-11-28 | The vault defaults to `<userData>/vault` (`%APPDATA%\Central Brain\vault` on Windows, `~/Library/Application Support/Central Brain/vault` on macOS), created automatically; there is no first-run folder picker. The data folder name is pinned to "Central Brain" in dev and packaged builds. A folder picker only appears when the vault folder is missing or unreadable. Supersedes the first-run picker in the foundations plan. | Zero setup for a local-first app; the user can still find the plain files. |
| D17 | 2026-11-28 | Trashing an item stamps the item and every live descendant with one shared `deletedAt`; descendants already in the trash keep their own. Archived lists an item only if its `deletedAt` differs from its parent's. Restoring an item whose ancestor is still in the trash also restores the ancestors on the path to it (not their other children), so the item is reachable; those siblings stay in Archived with their own rows. | Keeps D14 and the "child trashed earlier keeps its own row" rule consistent, and avoids restoring a note under a hidden parent. The plan did not cover restoring a child of a trashed parent. |
| D18 | 2026-11-28 | `VaultWatcher` (chokidar) watches the vault, ignoring `.central-brain/`, `files/` image folders and `*.tmp`, and events outside the vault folder. Events are debounced (300 ms, at most 2 s of postponement), then the vault is rescanned; the renderer is notified only if the index actually changed, so the app's own writes stay quiet. A 3 s health check also reports the vault folder going missing, because file events do not reliably report that (Electron's Node emitted an EPERM error and no events when the watched root was deleted). | Outside edits show up without a restart, without refresh loops, and a vanished vault shows the re-pick screen. |
| D19 | 2026-11-28 | Packaging and distribution are deferred: the app is not expected to ship as a downloadable installer, so the packaging smoke test is dropped from the foundations plan. It runs from source (`npm run dev`). The template's electron-builder config and `build:*` scripts stay in place, unused. | Not a downloadable app for now; revisit if that changes. Packaging would also need a check that chokidar 6 (ESM-only) loads from an installed build. |
| D20 | 2026-11-28 | Note images are stored as `files/<uuid>.<ext>` beside `main.md` and referenced by that relative path in the Markdown. The renderer loads them through a custom `cb-asset://note/<noteId>/files/<name>` protocol that serves only image files directly inside a note's `files/` folder, so the renderer never sees disk paths and the Markdown stays portable. Images are limited to PNG, JPG, GIF, WebP and SVG, up to 25 MB. | Keeps the CSP strict (`img-src` adds only `cb-asset:`), works for trashed and restored notes, and exports cleanly. |
| D21 | 2026-11-28 | Link preview cards come from the main process (`link:preview`), which fetches a page's Open Graph data, fetches its image and returns it as a `data:` URI, and caches both in memory and in `.central-brain/link-previews.json` (fresh for 7 days, kept as a fallback when a refresh fails, 5 minute retry delay after a failure). A card is stored as a paragraph holding only the URL; applying a new web link in the popover also inserts that card after the paragraph when the page has a preview. Because a card fetches on its own whenever a note opens, only public web addresses on ports 80 and 443 are fetched: not localhost, private, link-local or reserved ranges, not credentials in the URL, with every redirect and image re-checked. DNS rebinding between the check and the request is not defended against. `window.open` only hands http(s) and mailto links to the OS. | The renderer's CSP stays strict, notes show cards offline, and opening a note from elsewhere cannot make the app probe the user's own network. |
| D22 | 2026-11-28 | Export asks only for a note id and a format; the file name and place come from the native Save As dialog and paths never reach the renderer. Markdown export writes a standalone `.md` with a `# Title` line (the title is stored apart from the body) and the images it uses in `<name>.assets/` beside it, with image paths rewritten and URL-encoded. Child page links, which would point at notes outside the export, become a plain list of the live titles; trashed children are dropped; code fences are left untouched. PDF export loads a read-only `/print/<id>` route in a hidden window and calls `printToPDF` once images, diagrams and link cards have finished loading, so it uses the same rendering as the screen. | The exported file stands on its own in any Markdown editor, and the PDF cannot drift from the on-screen look because it is the same renderer. |
| D23 | 2026-11-28 | Blocks are draggable and selectable, as in Notion. A grip appears left of the hovered block, centred on the block's first row: on every top-level block and on every list item at its own nesting level, but not on a list as a whole and not on table rows or cells. Dragging the grip moves the block and clicking it selects the block, after which Delete removes it. A dragged block lands between top-level blocks only, never inside a list item or table cell, before or after the block under the pointer by which vertical half it is in; dragged list items keep ProseMirror's default so they reorder inside their list. The app draws the drop line itself at the real landing position, and image files dropped from outside use the same position logic. The grip is TipTap's DragHandle extension added with the other extensions: the React wrapper registers its plugin after the editor exists, which stopped the slash menu from opening. Boxed blocks (image, code, table, card) have more inner padding, and every block has a little padding of its own so the grip, the selection highlight and the drop line have room. | Moving content around is basic to a block editor. Without the top-level rule a block dropped next to a list ended up inside its first item. |

## Open

None right now.
