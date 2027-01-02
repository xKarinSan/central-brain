# Architecture

Central Brain is a single Electron app: a **modular monolith** split across two processes (renderer and main). The services in the main process are plain TypeScript classes that call each other directly. They are not separate deployable services, and IPC is only the boundary between the renderer and main.

Everything below is **built**. The plans it came from are [01-foundations](plans/complete/01-foundations.md) and [02-notes](plans/complete/02-notes.md) and [03-diagrams](plans/complete/03-diagrams.md), and the later changes from [04-ui-feedback](plans/complete/04-ui-feedback.md), [05-diagram-gaps](plans/complete/05-diagram-gaps.md), [06-web-sandbox](plans/complete/06-web-sandbox.md), [07-feedback-5-12](plans/complete/07-feedback-5-12.md), [08-video-block](plans/complete/08-video-block.md), [09-tabs](plans/complete/09-tabs.md), [10-website-capture](plans/complete/10-website-capture.md), [11-chrome-sign-in](plans/complete/11-chrome-sign-in.md), [12-note-diagram-bridge](plans/complete/12-note-diagram-bridge.md), [13-mcp-server](plans/complete/13-mcp-server.md), [14-copy-link](plans/complete/14-copy-link.md) and [15-releases-and-auto-update](plans/complete/15-releases-and-auto-update.md).

For the main flows step by step (startup, tabs, autosave, search, export, video snapshot and more), see [key-processes.md](key-processes.md).

## Process overview

```mermaid
flowchart LR
  subgraph R["Renderer process (React 18, Tailwind, Zustand, React Router)"]
    UI["Pages and components<br/>AppShell, TabBar, Sidebar, Home, Archived, ConfirmDialog,<br/>NotePage + TipTap editor, comments panel,<br/>DiagramPage + Excalidraw canvas, bookmarks, PrintPage (built)"]
    Store["Zustand stores<br/>vault, layout, tabs (built)"]
    UI --> Store
    McpUi["McpHost: confirmations, note holds<br/>/mcp-render in a hidden window (built)"]
  end

  subgraph P["Preload (contextIsolation: true, sandbox: true)"]
    Bridge["window.api<br/>typed bridge (built)"]
  end

  subgraph M["Main process (Node)"]
    IPC["IPC handlers<br/>thin facade (built)"]
    Naming["NamingService<br/>(built)"]
    Trash["TrashService<br/>soft delete, restore, purge (built)"]
    Vault["VaultService<br/>scan, index, paths, atomic write<br/>(built)"]
    Watcher["VaultWatcher (chokidar)<br/>debounced rescan, health check (built)"]
    Notes["NoteService<br/>read, save, images, comments (built)"]
    Bookmarks["BookmarkService<br/>ordered bookmark list (built)"]
    Diagrams["DiagramService<br/>read, save, thumbnail, export (built)"]
    Links["LinkPreviewService<br/>Open Graph fetch, cached (built)"]
    Export["ExportService + PDF<br/>Markdown and printToPDF (built)"]
    Assets["cb-asset:// protocol<br/>note images (built)"]
    Handoff["Chrome handoff server<br/>127.0.0.1, one login, short-lived (built)"]
    IPC --> Naming
    IPC --> Trash
    IPC --> Notes
    IPC --> Bookmarks
    IPC --> Diagrams
    IPC --> Links
    IPC --> Export
    Mcp["MCP server and tools<br/>127.0.0.1, token, off by default (built)"]
    IPC --> Handoff
    IPC --> Mcp
    Notes --> Vault
    Bookmarks --> Vault
    Diagrams --> Vault
    Export --> Notes
    Assets --> Notes
    IPC --> Vault
    Naming --> Vault
    Trash --> Vault
    Watcher --> Vault
    Mcp --> Notes
    Mcp --> Diagrams
    Mcp --> Trash
    Mcp --> Export
    Mcp --> Vault
  end

  Disk[("Vault folder on disk<br/>notes/, diagrams/, .central-brain/index.json")]

  Store -->|"calls"| Bridge
  Bridge <-->|"ipcRenderer.invoke / ipcMain.handle"| IPC
  Vault <--> Disk
  Ext["Chrome extension<br/>extension/chrome (built)"] -.->|"POST /handoff: one site's cookies"| Handoff
  Disk -.->|"outside edits"| Watcher
  IPC -.->|"vault:changed (changed / unavailable)"| Bridge
  Claude["The user's Claude<br/>Code or Desktop"] -->|"tool calls over HTTP"| Mcp
  Mcp <-.->|"mcp:event / mcp:reply"| Bridge
```

## Layers

| Layer                          | Responsibility                                                                                                                                                                                                                                                                                                                                                                                                                     | Talks to                         |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Renderer                       | UI and view state only. It never sees file paths, only item ids.                                                                                                                                                                                                                                                                                                                                                                   | `window.api`                     |
| Preload                        | Exposes a typed `window.api` through `contextBridge`. No logic.                                                                                                                                                                                                                                                                                                                                                                    | Main via `ipcRenderer`           |
| IPC handlers                   | Validate input and forward to a service.                                                                                                                                                                                                                                                                                                                                                                                           | Services                         |
| `NamingService`                | `untitled`, `untitled (1)`, ... unique among non-deleted items of the same type.                                                                                                                                                                                                                                                                                                                                                   | `VaultService`                   |
| `TrashService`                 | Soft delete and restore cascade to descendants. Purge is a recursive `fs.rm`.                                                                                                                                                                                                                                                                                                                                                      | `VaultService`                   |
| `NoteService`                  | Reads and saves a note (frontmatter and body), stores images in `files/`, resolves image paths for the `cb-asset://` protocol, reads and saves the note's `comments.json` (validated in `comments.ts`).                                                                                                                                                                                                                            | `VaultService`                   |
| `BookmarkService`              | The ordered list of bookmarked notes and diagrams in `.central-brain/bookmarks.json`. Trashed items are hidden but keep their place; purged ones are dropped on the next save.                                                                                                                                                                                                                                                     | `VaultService`                   |
| `DiagramService`               | Reads and saves a diagram's `.excalidraw` scene, its name (in `metadata.json`) and its Home thumbnail, and copies the scene out for `.excalidraw` export.                                                                                                                                                                                                                                                                          | `VaultService`                   |
| `ProjectService`               | Reads and edits a diagram project's name and description (in its `metadata.json`).                                                                                                                                                                                                                                                                                                                                                 | `VaultService`                   |
| `VaultOperations`              | Moves and duplicates notes, diagrams and projects (new uuids, child links kept in step).                                                                                                                                                                                                                                                                                                                                           | `VaultService`                   |
| `LinkPreviewService`           | Fetches Open Graph data and the page image for a link (a YouTube video through oEmbed, D42), public web addresses only, cached in memory and in `.central-brain/link-previews.json`.                                                                                                                                                                                                                                               | The network                      |
| `SearchService`                | Searches live notes, diagrams and projects: every word must match, in the title and path first, then in the file text (read lazily, cached by modified time and size). Newest first, 50 per group.                                                                                                                                                                                                                                 | `VaultService`                   |
| `ImportService`                | Imports `.excalidraw` files and folders (up to 200): each file is validated, a folder becomes a project, a bad file is reported and the rest still import.                                                                                                                                                                                                                                                                         | `DiagramService`, `VaultService` |
| Video IPC (`ipc/video.ts`)     | Reads the current frame of a YouTube player by running one fixed script inside the player's frame (the key is validated, the result size-capped), or captures a validated rectangle of the window.                                                                                                                                                                                                                                 | The window (`webContents`)       |
| `ClipService`                  | The one clip taken from a website, in `.central-brain/clip/`: begin (wipes the old one), add image, save, read, paste into a note (copies its images in), create a note from it.                                                                                                                                                                                                                                                   | `VaultService`, `NoteService`    |
| Browser IPC (`ipc/browser.ts`) | Picks and captures in the page of a browser tab: runs one fixed script (`browser/pageScript.ts`) in an isolated world, downloads the images through the tab's session, validates every answer; hardens the `<webview>` guests (D44); for **Sign in via Chrome** it runs a short-lived loopback server (`browser/handoffServer.ts`) that takes one login from the Chrome extension and sets the cookies in the tab's session (D47). | The tab's web page               |
| `ExportService`                | Writes a note out as standalone Markdown with its images beside it. PDF is made by a hidden window printing the `/print/<id>` route.                                                                                                                                                                                                                                                                                               | `NoteService`, `VaultService`    |
| `VaultService`                 | The only code that touches the vault on disk. Scan, load and save the index, resolve paths, atomic writes.                                                                                                                                                                                                                                                                                                                         | Disk                             |
| Watcher                        | Picks up outside edits and refreshes the index and tree.                                                                                                                                                                                                                                                                                                                                                                           | `VaultService`                   |

## Renderer: navigation and tabs

The route decides what is shown (`/`, `/note/:id`, `/diagram/:id`, `/project/:id`, `/archived`). There is no active-item field in any store.

Tabs (plan 09) sit on top of that. A tab is only `{ id, path }`, and **the active tab's path is always the current route**, so only the shown page is mounted. The note, diagram and project pages are unchanged: they read `useParams()` and save on unmount, which already covers a tab switch. Keeping hidden pages mounted was rejected because they assume one instance (the diagram page's window key listener, the video player registry, one shared scroll area).

```mermaid
flowchart LR
  Pages["Links, sidebar, search,<br/>breadcrumbs, redirects"] -->|"navigate(path)"| Router["React Router<br/>(HashRouter)"]
  Router -->|"useTabSync"| Tabs["tabsStore (Zustand)<br/>pure helpers + persistence"]
  Bar["TabBar, tab shortcuts,<br/>new-tab link props"] -->|"useTabActions"| Tabs
  Tabs -->|"then navigate(active path)"| Router
  Tabs -->|"save"| LS[("localStorage<br/>central-brain.tabs")]
```

| Part                            | Role                                                                                                                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `store/tabsStore.ts`            | The tab state and its pure functions (open, close, move, cycle, jump, close for a path), the shortcut predicate, route parsing and titles, save and load. Never navigates       |
| `hooks/useTabs.ts`              | `useTabActions` (update the store, then navigate, and keep each tab's scroll), `useTabSync` (route to store, and the one-time restore), `useTabShortcuts`, `useNewTabLinkProps` |
| `components/TabBar.tsx`         | The strip above the page: switch, close, reorder by dragging, the "+" button                                                                                                    |
| `main/index.ts` (`installMenu`) | An application menu without "Close window", so Ctrl/Cmd+W reaches the page                                                                                                      |

Saved tabs are stored with the vault path, so another vault starts fresh, and every saved tab is checked on load (print routes and damaged data are dropped). Other renderer state: `vaultStore` (the tree, bookmarks, expanded rows) and `layoutStore` (sidebar, theme, search dialog), which keep their choices in `localStorage` with the same load and save pattern.

## Renderer: browser tabs

A `/browser/<id>` tab (plan 10, D44) shows a website in a `<webview>`. The router mounts only the shown tab's page, which would reload the site on every switch, so `BrowserHost` (in `AppShell`, beside the page area) keeps one `BrowserPane` per open browser tab and only hides the inactive ones. Their state (address, title, history flags, page id) is in `browserStore`, in memory only. Select mode puts `PickLayer` over the page; it asks main for one step at a time (`browser.pick`) and draws the boxes that come back. Copy and Write into new page run `captureSelection` (capture, then `clipToMarkdown`, then `clip.save`). **Sign in via Chrome** (plan 11, D47) is for sites that refuse an embedded browser, Google's sign-in above all: `BrowserPane` asks main (`browser.handoffStart`) to open the page in the user's Chrome, shows the one-time code in a band above the page and copies it, and waits for `browser.onHandoffDone`, then reloads the page. Main runs `browser/handoffServer.ts` for that, and only while a handoff waits: a `node:http` server on `127.0.0.1` that takes one login from the Chrome extension (`extension/chrome/`, not part of the app package) and sets the cookies in the tab's `cb-browser` session. `browser/handoff.ts` holds the pure rules (code, request checks, which cookies are kept, the Electron cookie form). In the web sandbox the same route shows `CapturePad`, a paste-in pad, because a web page cannot read other sites; the handoff is not needed there (the visitor's own browser is already signed in) and its three `Api` calls only exist as stubs that reject.

## Shared contract

`src/shared/api.ts` defines the IPC channel names and the `Api` type. Main, preload and renderer all import it, so a channel change that isn't applied everywhere fails the typecheck. New channels are added there first.

## Data on disk

```
<vault>/
  .central-brain/index.json     cache of all items (rebuildable)
  .central-brain/link-previews.json   cache of link preview cards
  .central-brain/bookmarks.json       ordered ids of bookmarked notes and diagrams
  .central-brain/clip/          the one clip from a website: clip.json and files/ (replaced on each capture)
  notes/<uuid>/main.md          frontmatter + markdown
  notes/<uuid>/files/           images (relative path in the Markdown)
  notes/<uuid>/comments.json    comment threads, each anchored by its text (absent when none)
  notes/<uuid>/<child-uuid>/    child pages nest as subfolders
  diagrams/<uuid>/main.excalidraw
  diagrams/<uuid>/metadata.json   name, isDeleted, lastModified, deletedDate
  diagrams/<uuid>/thumbnail.svg   cached Home preview, refreshed on save
                                  (metadata.json also holds projectId, the project it is in)
  projects/<uuid>/metadata.json   name, description, parent project, isDeleted, lastModified, deletedDate
```

App settings are outside the vault, in `settings.json` in the app's data folder: the chosen vault path, and whether the MCP server is on, its port and its token (stored as plain text).

Files on disk are the source of truth. If `index.json` is missing or stale it is rebuilt from the folder tree, note frontmatter, diagram and project `metadata.json`. Diagrams from before projects existed get a project when the vault is opened.

## How notes are stored

A note is plain Markdown that other tools can read. Anything the editor adds beyond Markdown has a fixed form, so the file loads back to the same blocks.

| In the editor           | In `main.md`                                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Child page              | `[Title](./<uuid>/main.md)` alone in a paragraph                                                                                |
| Link preview card       | the bare web address alone in a paragraph                                                                                       |
| Image                   | `![alt](files/<name>)`                                                                                                          |
| Indented blocks         | `<div data-indent>`, a blank line, the inner Markdown, a blank line, `</div>`; they belong to the block above                   |
| Video                   | the bare YouTube address alone in a paragraph                                                                                   |
| Toggle                  | `<details><summary>Title</summary>`, a blank line, the inner Markdown, a blank line, `</details>`. Open or closed is not saved. |
| Diagram                 | `[Title](diagram:<uuid>)` alone in a paragraph (stays text inside a list item or table cell). The note holds only the id.       |
| Table of contents       | `[TOC]` alone in a paragraph (stays text inside a list item or table cell)                                                      |
| Arrows                  | the `→` or `⇒` character; typing `->` or `=>` makes them                                                                        |
| Underline and highlight | `<u>` and `<mark>`                                                                                                              |
| Comments                | nothing: threads are in `comments.json` beside the note, anchored by their text, and drawn as highlights                        |

## Create-note flow

```mermaid
sequenceDiagram
  participant UI as Renderer (Home)
  participant API as window.api
  participant IPC as IPC handler
  participant N as NamingService
  participant V as VaultService
  participant D as Disk

  UI->>API: vault.create("note", parentId?)
  API->>IPC: invoke vault:create
  IPC->>N: next free title
  N->>V: titles of non-deleted notes
  N-->>IPC: "untitled (1)"
  IPC->>V: create note with title
  V->>D: write main.md (temp file, then rename)
  V->>D: update index.json (temp file, then rename)
  IPC-->>UI: new id
  UI->>UI: navigate to the note page
```

## Sandbox build

The web sandbox (plan 06) runs the same renderer and the same services in a page. The build swaps Node's `fs/promises`, `path` and `crypto` for browser versions, so nothing in `src/main/services/` changes. `VaultWatcher` (chokidar) and `LinkPreviewService` (network) are not used.

```mermaid
flowchart LR
  UI["Renderer (unchanged)<br/>window.api"] --> API["src/sandbox/api.ts<br/>forwards to the services"]
  API --> Services["Services (unchanged)<br/>VaultService, NoteService, SearchService..."]
  Services -->|"fs/promises, path, crypto"| Shim["src/sandbox/fs.ts<br/>in-memory tree, Node error codes"]
  Shim -->|"write-through"| IDB[("IndexedDB<br/>one entry per path")]
  Shim -.->|"BroadcastChannel (tabs.ts)"| Other["Other tabs reload and refresh"]
```

| Part                     | Role                                                                                                                                                                                                                      |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vite.sandbox.config.ts` | Builds `out/sandbox`, aliases the three modules, sets `__SANDBOX__` (false in the Electron build).                                                                                                                        |
| `fs.ts`, `idb.ts`        | The `fs/promises` subset the services use. Temp files from `atomicWrite` are never stored; only the rename is. Modified times always increase.                                                                            |
| `api.ts`                 | Builds the services on `/vault` and implements `Api`. Browser-only parts (download, print) are passed in, so it runs in plain tests.                                                                                      |
| `seed/`                  | A demo vault in the real vault format, copied in on the first visit (`scripts/make-seed.mjs`).                                                                                                                            |
| `images.ts`              | Note images as `blob:` URLs, in place of the `cb-asset://` protocol.                                                                                                                                                      |
| `printNote.ts`           | PDF: a hidden frame loads `/print/<id>`, waits for `data-print-ready`, then opens the print dialog.                                                                                                                       |
| `tabs.ts`                | Tells other **browser** tabs after a write, so they re-read storage. (Not the in-app tabs; those save their list in `localStorage`, which browser tabs of the same site share, so the last one to change wins on reload.) |

## MCP server (plan 13)

The user's own Claude reaches the vault through an MCP server in the main process. Claude is the harness; the app only offers tools.

```mermaid
flowchart LR
  Claude["Claude Code / Desktop"] -->|"Streamable HTTP, token"| Server["mcp/server.ts<br/>127.0.0.1"]
  Server --> Tools["mcp/tools.ts"]
  Tools --> Services["the same services the UI uses"]
  Tools <-->|"confirm, hold, release"| Page["main window<br/>McpHost"]
  Tools -->|"mcp/render.ts"| Hidden["hidden window<br/>/mcp-render"]
```

| Part                | Role                                                                                               |
| ------------------- | -------------------------------------------------------------------------------------------------- |
| `mcp/index.ts`      | Settings (on/off, port, token), lifecycle, IPC.                                                    |
| `mcp/server.ts`     | HTTP without sessions. Refuses a wrong `Host`, any `Origin`, or a missing token.                   |
| `mcp/tools.ts`      | The 18 tools and their input checks. Takes and returns ids, never paths; also takes a copied item link where an id goes (`shared/itemLink.ts`).                           |
| `mcp/bridge.ts`     | Asks the page something and waits: approval, or saving and locking open notes.                     |
| `mcp/render.ts`     | Converts Mermaid and draws PNG/JPEG in a hidden window, which has the DOM and fonts main does not. |
| `renderer/src/mcp/` | The confirmation dialog, and the holds that stop an open note overwriting a tool's write.          |

On connect the server sends the client short instructions: search the vault straight away when the user asks about something they may have saved, and say so if nothing matches.

The server runs only while the app is open. It reads the open vault on each call, so switching vaults needs no restart. The web sandbox has no server: its `mcp` calls are stubs.

## Releases and auto-update (plan 15)

A push to `main` runs the typecheck and tests (`.github/workflows/test.yml`). A `v<a.b.c>` tag runs `release.yml`, which runs them again and then publishes the Windows installer to GitHub Releases and the sandbox to GitHub Pages. In the installed app, `main/updater.ts` checks those releases, downloads a newer one and tells the page, which shows `UpdateButton`. Before quitting, the main process waits for saves in progress (`main/pendingWrites.ts`).

## Future boundary

AI reaches the app only through the MCP server above; Claude is the harness (D49). If the app ever runs its own agent loop, that would be a separate local process the main process talks to, and the first place where service-style isolation would start to apply.
