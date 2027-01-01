# Key processes

The core flows of Central Brain, step by step: what the user does, which code takes part, and the rules that are easy to miss. For how the pieces are laid out, see [architecture.md](architecture.md). For why a choice was made, see [decisions.md](decisions.md).

Paths are relative to `src/`. "Renderer" is `renderer/src/`, "main" is `main/`. All of this is read from the code; timings are the constants in the source.

| #   | Process                                                                                       | Where it starts                 |
| --- | --------------------------------------------------------------------------------------------- | ------------------------------- |
| 1   | [Start the app and open the vault](#1-start-the-app-and-open-the-vault)                       | `main/index.ts`, `VaultGate`    |
| 2   | [Open an item, and work in tabs](#2-open-an-item-and-work-in-tabs)                            | Any link, `TabBar`              |
| 3   | [Create an item](#3-create-an-item)                                                           | Sidebar "+" buttons, Home       |
| 4   | [Edit a note and autosave](#4-edit-a-note-and-autosave)                                       | `NotePage`                      |
| 5   | [Comment on text](#5-comment-on-text)                                                         | Bubble toolbar, comments panel  |
| 6   | [Edit a diagram](#6-edit-a-diagram)                                                           | `DiagramPage`                   |
| 7   | [Import diagrams](#7-import-diagrams)                                                         | Diagrams section, upload button |
| 8   | [Search](#8-search)                                                                           | Ctrl+K                          |
| 9   | [Move and duplicate](#9-move-and-duplicate)                                                   | Drag, row "..." menu            |
| 10  | [Trash, restore and delete for good](#10-trash-restore-and-delete-for-good)                   | Page menus, Archived            |
| 11  | [Export](#11-export)                                                                          | Page menus                      |
| 12  | [Video block: snapshot and timestamped notes](#12-video-block-snapshot-and-timestamped-notes) | Note editor                     |
| 13  | [Capture from a website](#13-capture-from-a-website)                                          | Browser tab                     |
| 14  | [Sign in to a site through Chrome](#14-sign-in-to-a-site-through-chrome)                      | Browser tab                     |
| 15  | [Pick up edits made outside the app](#15-pick-up-edits-made-outside-the-app)                  | `VaultWatcher`                  |
| 16  | [Show a diagram in a note](#16-show-a-diagram-in-a-note)                                      | Note editor, `/`                |
| 17  | [Claude changes the vault (MCP)](#17-claude-changes-the-vault-mcp)                            | The user's Claude               |

## 1. Start the app and open the vault

```mermaid
flowchart TD
  A["App ready"] --> B["initVault()"]
  B --> C{"settings.json<br/>has vaultPath?"}
  C -->|yes| D["open(saved path)"]
  C -->|no| E["mkdir userData/vault<br/>open(default)"]
  D --> F{"usable folder?"}
  E --> F
  F -->|no| G["status: unavailable"]
  F -->|yes| H["VaultService.init:<br/>create notes/ diagrams/ projects/<br/>scan the folders, rebuild index.json"]
  H --> I["Build services, start VaultWatcher"]
  I --> J["status: ready"]
  G --> K["Window opens, VaultGate shows<br/>'Vault folder not found'"]
  J --> L["Window opens, VaultGate renders the app"]
  K -->|"Choose folder"| D
  L --> M["AppShell: vaultStore.refresh()<br/>getTree + bookmarks.list"]
```

1. `main/index.ts` points `userData` at `%APPDATA%\Central Brain` (`CENTRAL_BRAIN_USER_DATA` overrides it), builds the app menu, registers the IPC, and runs `await initVault()` before it creates the window. The renderer therefore starts after the vault has opened or failed.
2. `initVault()` (`main/ipc/vault.ts`) reads `settings.json`. A saved `vaultPath` is opened as it is, with no fall-back to the default if it is bad. With none saved it creates and opens `<userData>/vault`.
3. `open(path)` closes any open vault and checks that the folder is a directory with read and write access. If it is not, the status is `unavailable` and no services are built.
4. A usable vault builds `VaultService`, then the other services (trash, notes, diagrams, projects, operations, bookmarks, search, link previews) and the watcher.
5. **`index.json` is never trusted.** `init()` rebuilds the index from note frontmatter and the diagram and project `metadata.json` files, repairs parents, gives each diagram that has no project a project of its own (only at open), then overwrites `index.json`. A missing or damaged index never matters.
6. In the renderer, `VaultGate` asks `vault.getStatus()`. `ready` renders the app. Anything else shows the re-pick screen. A folder picked there is saved to `settings.json` only if it opens as `ready`.
7. `AppShell` mounts, calls `refresh()` once, and restores the saved tabs (process 2).
8. After creating the window, main starts the MCP server if it was left on (process 17).

## 2. Open an item, and work in tabs

The route decides what is shown (`/`, `/note/:id`, `/diagram/:id`, `/project/:id`, `/archived`). A tab is only a saved route `{ id, path }`, and the active tab's path is always the current route. Only the shown page is mounted.

```mermaid
flowchart LR
  Click["Click, search, breadcrumb,<br/>trash redirect"] -->|"navigate(path)"| Route["Router location"]
  Route -->|"useTabSync"| Store["tabsStore<br/>setActivePath"]
  Tab["Tab click, Ctrl+Tab, close"] -->|"useTabActions"| Store
  Store -->|"then navigate(active path)"| Route
  Store -->|"every change"| LS[("localStorage<br/>central-brain.tabs")]
```

| Action                                                                    | Result                                                                                                         |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Plain click on any link or sidebar row                                    | Replaces the current tab's page                                                                                |
| Ctrl/Cmd+click, middle-click, "Open in new tab", Ctrl/Cmd+Enter in search | New tab to the right of the current one, shown at once                                                         |
| Ctrl/Cmd+T, the "+" button                                                | New Home tab                                                                                                   |
| Ctrl/Cmd+W, the x, middle-click on a tab                                  | Closes it. The tab to its right is shown (the left one if it was last). Closing the last tab leaves a Home tab |
| Ctrl+Tab, Ctrl+Shift+Tab, Ctrl+PageDown, Ctrl+PageUp                      | Next or previous tab, wrapping                                                                                 |
| Ctrl/Cmd+1 to 8, Ctrl/Cmd+9                                               | That tab, or the last tab for 9                                                                                |
| Drag a tab                                                                | Reorders                                                                                                       |

Rules:

- **One direction of control.** `tabsStore` never navigates. Tab actions (`hooks/useTabs.ts`) update the store, then move the route. `useTabSync` does the reverse for every route change, so existing `navigate()` calls and links work unchanged.
- **Switching is a page unmount.** The old page saves on unmount (processes 4 and 6). The tab's scroll position is kept in memory per tab and route, and restored with retries for about a second.
- **Restore.** On the first render the saved tabs for this vault are loaded and the router moves to the saved active tab. A route other than Home that the window is already on (a reload, a deep link) wins. Tabs saved for another vault, print routes and damaged data are ignored.
- **Trash.** Trashing an item closes its other tabs. A tab for an item that is gone shows the page's "not found" state.
- **Shortcuts** are captured on `window` before the editor sees them, with exact modifiers. `main/index.ts` sets an app menu without "Close window" so Ctrl/Cmd+W reaches the page. In a browser (the sandbox) the browser keeps Ctrl+T, W and Tab, so tabs there work with the mouse.

## 3. Create an item

```mermaid
sequenceDiagram
  participant UI as Renderer
  participant S as vaultStore
  participant API as window.api
  participant M as Main (IPC, services)
  UI->>S: createItem(type, parentId?)
  S->>API: vault.create(type, parentId)
  API->>M: invoke vault:create
  M->>M: NamingService: next free "untitled (n)"
  M->>M: write main.md or main.excalidraw, update index (temp file, then rename)
  M-->>S: new id
  S->>S: refresh() the tree
  UI->>UI: navigate('/note/id', { state: { fresh: true } })
```

- Names are `untitled`, `untitled (1)`, ... unique among the live items of the same type.
- `fresh` lets the new page show at once without waiting to read what it knows is empty. The sidebar row fades in.
- A new diagram can be created inside a project (the "+" on a project row). A new child page is created from a note.

## 4. Edit a note and autosave

1. TipTap's `onUpdate` serialises the document to Markdown and compares it with the last value. Editor housekeeping (such as the trailing empty paragraph) gives identical text and does not save. A title edit counts as a change too.
2. A change marks the page dirty ("Unsaved changes") and restarts a **1.5 s** timer.
3. `flush()` runs when the timer fires, and also on unmount, on `beforeunload`, and before export, duplicate, show-in-folder and trash. It calls `note.save(id, markdown, title?)`. A blank title is never sent.
4. Main (`NoteService.save`, inside `runExclusive`): re-read the frontmatter, write `title` and `lastUpdatedAt` plus the body with **`atomicWrite`** (a `.tmp` file beside it, then `rename`), update the index entry, save the index.
5. Status shows "Saving...", then "Saved locally". On failure it shows "Save failed", the page stays dirty, and the next edit or flush retries. There is no timer-based retry.
6. A title change also refreshes the sidebar tree.

What is stored (the file is plain Markdown that round-trips): child pages as `[Title](./<uuid>/main.md)` alone in a paragraph, images as `![alt](files/<name>)`, toggles as `<details>`, a table of contents as `[TOC]`, a video as a bare YouTube URL in a paragraph. See [architecture.md](architecture.md#how-notes-are-stored).

Images pasted or dropped are sent to `note.addImage`, which checks the type (PNG, JPG, GIF, WebP, SVG) and a 25 MB cap, then writes `files/<uuid>.<ext>` with `atomicWrite`. The note shows them through the `cb-asset://` protocol.

## 5. Comment on text

1. Select text and add a comment. `captureAnchor` records the selected text (up to 2000 characters) plus 30 characters of context either side. The draft is a decoration, not part of the document.
2. Threads live in `notes/<id>/comments.json`. **The Markdown holds no comment marks.**
3. On load, each thread is re-anchored: every occurrence of its text is found and scored by how much of the stored context matches, and the best one wins. A thread whose text is gone is listed as "Text not found" and is never deleted automatically.
4. After 1.5 s without edits the stored anchors are refreshed from the current text, and saved only if they changed.
5. Each comment action (add, reply, edit, delete, resolve) saves at once. The main process validates strictly (500 threads, 200 comments per thread, 10,000 characters per body) and removes the file when there are no threads. A damaged file is read leniently: a bad thread is skipped, the rest are kept.

## 6. Edit a diagram

1. `DiagramPage` reads the scene and parses it. A scene that does not parse shows a "damaged diagram" screen with "Show file in folder", and the file is left alone.
2. Excalidraw's `onChange` fires on pan, zoom and selection too, so the page compares a signature (scene version plus file count) and only a real change schedules a save. A rename is tracked separately.
3. Autosave runs **1 s** after the last change. `flush()` forces a white background, makes an SVG thumbnail (an empty canvas gives none, which deletes `thumbnail.svg`; a very large one is re-drawn without images), and calls `diagram.save`. It also runs on unmount, on `beforeunload`, and before export, duplicate and trash.
4. Main (`DiagramService.save`): enforce the 200 MB cap and that the data is an Excalidraw scene, then `atomicWrite` `main.excalidraw`, `metadata.json` (name, `lastModified`) and `thumbnail.svg`, then update the index.
5. Export to `.excalidraw` copies the file on disk (after a flush). Export to PNG is drawn in the renderer at 2x on white and sent to main as bytes. Main owns the Save As dialog, so the renderer never sees a path.

## 7. Import diagrams

1. Pick files or a folder in the Diagrams section. The renderer keeps only `.excalidraw` files, ignores dot-folders, and stops at **200** files.
2. The tree goes to `diagram:importMany`, which validates each file again (text, size, valid scene). A bad file lands in `failed[]` with a reason and the others still import.
3. A loose file becomes a diagram in a project of its own. A folder becomes a project, sub-folders become child projects, and folders with no valid file below them are not created. Project names are unique among siblings (`Plans`, `Plans (2)`).
4. Imported diagrams get a new id and a name from the file. They have no thumbnail until the first edit.
5. The app refreshes the tree, shows a summary (failures and skipped files), and opens the new project, or the diagram when one loose file was imported.

## 8. Search

1. Ctrl/Cmd+K (or P) opens the dialog. A Ctrl+K the editor used for a link is left alone.
2. Typing waits **120 ms**, then calls `vault.search(query)`. Only the newest request's answer is shown. An empty query returns recently edited items. A query is limited to 200 characters.
3. `SearchService` searches live notes, diagrams and projects. Terms are split on whitespace and must **all** match, as case-insensitive substrings. Terms are checked against the title and the parent path first, and only the rest are checked against the text of the file (note body without Markdown syntax, diagram text elements, project description). File text is read lazily and cached by modified time and size.
4. There is no relevance score. Each group is sorted by last modified, newest first, and cut at 50. Groups are "Notes" and "Diagrams and projects".
5. Arrow keys move, Enter opens, Ctrl/Cmd+Enter or Ctrl/Cmd+click opens in a new tab, Esc closes.

## 9. Move and duplicate

**Move** (drag a row, or "Move to..." in the row menu)

1. The renderer only offers legal targets: a note goes under a note or to the top level, a project under a project or to the top level, a diagram into a project. Never into itself or its own subtree.
2. `VaultOperations.move` checks it again on the server (item exists and is live, target is live and the right type, no cycles, a diagram cannot be top level) and runs exclusively.
3. A note's folder moves with it (a rename, falling back to copy and delete on Windows lock errors), and the **child link line is edited**: added to the new parent's body and removed from the old one's. Projects and diagrams live in flat folders, so only their `parent` or `projectId` in `metadata.json` changes.
4. The renderer refreshes, expands the target, and **leaves a parent note that was open**, going to the moved note instead. The open editor holds the old text and could write it back over the edited link line.

**Duplicate**

1. The page flushes first, so the copy is made from what is on disk.
2. Every item in the copy gets a new uuid. Only the top item's title gets " copy". Comments and images are copied, links are remapped to the new children, and trashed children are not copied. A copy that fails partway is cleaned up.
3. The app refreshes and opens the copy.

## 10. Trash, restore and delete for good

```mermaid
stateDiagram-v2
  [*] --> Live
  Live --> Trashed: Move to trash (item and live descendants share one deletedAt)
  Trashed --> Live: Restore (item, its trashed ancestors, its trashed descendants)
  Trashed --> [*]: Delete for good (recursive rm, link line removed from the parent)
```

1. **Trash** flushes the page, calls `vault.trash`, refreshes, closes the item's other tabs, and goes to the parent note, or Home. The item and all its live descendants are stamped with the same `deletedAt`, deepest first, so an interruption leaves a restorable state. Selecting a child-page row in a note and pressing Backspace trashes that child.
2. **Archived** lists only the items trashed on their own: children trashed with their parent do not get a row. Rows can be filtered (all, notes, diagrams). Projects count as diagrams. Each row shows its parent path and sub-page count.
3. **Restore** clears the deleted flags of the item, of any trashed ancestors on the way up (so it is reachable), and of all its trashed descendants.
4. **Delete for good** (after a confirm dialog) works only on an item that is already in the trash. It removes the folders and the index entries, and, for a child of a note, removes its link line from the parent's `main.md`.
5. **Child links stay while trashed.** A trashed child's row is hidden in the parent note, and reappears when it is restored.
6. **Bookmarks** of trashed items are hidden but keep their place. Purged ones are dropped when the list is next saved. The list is capped at 500.

## 11. Export

| Export                   | Flow                                                                                                                                                                                                       |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Note to Markdown         | Flush, **Save As** (main owns the dialog), then write `<name>.assets/` with the images first and the `.md` last. Image links are rewritten, child pages become a plain list, trashed children are left out |
| Note to PDF              | Flush, **Save As**, then render. Details below                                                                                                                                                             |
| Note and sub-pages (zip) | Offered when the note has child pages (not in the sandbox). One `main.pdf` per page, in folders that follow the page tree, stored in a zip. A page that fails is listed as skipped, the rest are kept      |
| Project to PDF           | Render **first**, then Save As, so cancelling discards the PDF. A page per diagram, in an A4 size and orientation that fits the diagram                                                                    |
| Diagram                  | `.excalidraw` (the file) or PNG (see process 6)                                                                                                                                                            |

**How a PDF is made** (the same rendering as on screen):

1. Main opens a hidden window (900 x 1200, no background throttling) and loads the read-only `/print/<id>` route (`/print-project/<id>/<scope>` for a project). Print styling is white paper, whatever the screen theme is.
2. The page loads the note and renders it with the same editor extensions. Videos print as poster cards.
3. The page polls every 100 ms and sets `data-print-ready` after three quiet polls (no loading marker, no pending Mermaid, no incomplete image), or after 15 s. Main polls for it, with a 20 s limit, and then calls `printToPDF` (A4, background on, 0.6 in margins).
4. A project page draws each diagram with `exportToBlob` at 2x, capped at 2400 px on the longest side, and gives each its own `@page` size. One diagram that fails shows "could not be drawn" and the others still print. Ready is set after the images load, or after 60 s.
5. The hidden window is always destroyed. The renderer only gets `{ status, fileName, skipped? }`, never a path.

Claude can start the same exports with `export_item` (process 17), which also offers JPEG for a diagram. The app's own Export menu does not.

## 12. Video block: snapshot and timestamped notes

A video is a paragraph holding only a YouTube URL, so the file stays plain Markdown. Pasting or loading such a link makes the player block.

```mermaid
flowchart TD
  S["Snapshot button"] --> F["video.frame(frameKey)<br/>main runs a fixed script inside the player's frame"]
  F -->|"PNG + currentTime"| Save
  F -->|"null (not ready) or sandbox"| W{"Overlay gone?<br/>(playing untouched 4.5 s)"}
  W -->|yes| C
  W -->|no| R["Mute, hide captions, go back 4.5 s,<br/>replay until the overlay fades"]
  R --> C["Capture the video's rectangle<br/>(window pixels on desktop, tab capture in the sandbox)"]
  C --> Save["note.addImage to files/<uuid>.png"]
  Save --> Ins["Insert a [M:SS](youtu.be/ID?t=s) paragraph<br/>and an image below the video"]
```

1. **First choice (desktop).** The main process finds the child frame whose origin is `youtube-nocookie.com` and whose address carries the block's random key, and runs one fixed script in it. Inside the player's own page the `<video>` is not cross-origin, so the script draws it to a canvas and returns the PNG and `currentTime`: the video's own pixels, no overlay, about 50 ms. The key is validated, the result is size-capped, and the renderer sends no code.
2. **Fallback** (not ready yet, or the web sandbox): wait out the player's overlay as shown above, and capture the rectangle. The sandbox needs Chrome or Edge for tab capture. If the time is unknown, the user is asked for one (`754`, `12:34` or `1:02:03`).
3. The image is saved like a pasted image. The link and image go in one transaction, so one undo removes both, and each capture lands below the previous one from the same video.
4. **Timestamped note:** type in the Note panel and press Write. The first line becomes a paragraph with the timestamp link, further lines become paragraphs below it.
5. **Clicking a timestamp link** seeks the matching player (by `postMessage`) and scrolls to it, using a registry of players by video id. With the same video twice, the nearest block above the link is used. Ctrl, Cmd and Shift clicks, and links to videos not on the page, behave as normal links.

## 13. Capture from a website

1. The user opens a browser tab from the sidebar (`/browser/<id>`) and enters an address. The page loads in a `<webview>` in the in-memory `cb-browser` session. Switching tabs hides it; it is not reloaded.
2. **Select** puts the picker over the page. Moving the pointer asks the page (`browser.pick` hover) for the element under it and outlines it. A click selects it, Shift-click adds, the arrow keys widen to the parent or narrow to a child, a drag selects what the rectangle covers.
3. Right-click, then **Copy** or **Write into new page**. Main reads the selected elements as simple HTML, starts a new clip (deleting the old one), downloads each image through the tab's session and stores it in the clip.
4. The renderer turns the HTML into Markdown with the notes' own schema (a YouTube embed becomes a video block address, other video a poster and a link) and saves the clip.
5. Copy puts it on the clipboard (HTML marked with the clip id, and the Markdown). Pasting in a note then inserts the clip as blocks and copies its images into the note. Write into new page creates a top-level note and opens it in a new tab.
6. In the web version the page is not browsed: the visitor copies from their own browser and pastes into the pad, and steps 4 and 5 are the same.

## 14. Sign in to a site through Chrome

1. In a browser tab, **Sign in via Chrome** asks main to start a handoff. Main takes the page address from the tab itself, starts a server on `127.0.0.1` (random port), opens the page in the user's Chrome, and returns a code such as `51234-ABCD-EFGH`. The tab shows it in large type and copies it; the extension fills it in from the clipboard.
2. The user signs in in Chrome (Google accepts it there; a login Chrome already has works too), then opens the Central Brain extension, which has the code filled in from the clipboard, and presses Send. The extension asks for permission to read cookies of that site's domain and its subdomains (`https://*.reddit.com/*`, not just `www.reddit.com`, because login cookies belong to the whole domain), reads them (HttpOnly included) and posts them to the server.
3. The server checks the request (own address, extension origin, JSON, size cap), the code (constant time, once, 5 minutes, 5 wrong tries), and that the page is the tab's site. Cookies the site would not receive are dropped.
4. Main sets the cookies in the `cb-browser` session, brings the app window in front of Chrome, and tells the tab, which reloads signed in. The server then closes. Cancel, a timeout, too many wrong codes and quitting the app also close it. The extension shows how many cookies Chrome had, how many the app loaded, and the names (never values) of any it dropped or refused, which is how a login that did not take is diagnosed.
5. Nothing is saved: the login ends when the app quits (D44), so it is sent again after a restart.
6. In the web version there is no such button: the tab is a paste-in pad and the visitor's own browser is already signed in.

## 15. Pick up edits made outside the app

1. `VaultWatcher` (chokidar) watches the vault root. It ignores `*.tmp`, `.central-brain/` and `files/` folders, and waits for a file to stop changing for 150 ms.
2. Events are debounced: **300 ms** of quiet, but never more than **2 s** after the first pending event.
3. The rescan runs after in-flight changes, rebuilds the index from the folders, and compares it with the current one. **Only a real difference** is reported, so the app's own writes stay quiet and cause no refresh loop.
4. Main sends `vault:changed` (`changed` or `unavailable`). On `changed` the app refreshes the sidebar tree and the bookmarks.
5. A 3 s health check covers the vault folder being deleted or its drive removed, which file events do not report reliably. `unavailable` closes the vault and `VaultGate` shows the re-pick screen.
6. **Known gap:** an open note or diagram is not reloaded on `changed`. It keeps its in-memory text and can overwrite an outside edit on its next save.

## 16. Show a diagram in a note

1. In a note, `/` offers **Diagram (existing)** and **Diagram (new)**. _Existing_ opens a picker of live diagrams (`editor/DiagramPicker.tsx`); choosing one inserts a `diagramBlock` that refers to it, saved as `[Title](diagram:<uuid>)`. Nothing is moved or copied.
2. _New_ (`editor/diagramInPage.ts`) uses the project of the diagram most recently added to the page if it is still live; otherwise it makes a project named after the page (an ordinary project) and then the diagram in it. The block is inserted and the diagram opens in a new tab.
3. The block (`DiagramBlock.tsx`) is read-only. It shows the cached thumbnail, or draws the scene when there is none (`diagram/renderScene.ts`, Excalidraw loaded only then), and is read again when the window regains focus. A diagram in the trash shows "Diagram in trash" with Restore; one that is gone shows "Diagram not found".
4. Clicking the picture or **View** opens `DiagramViewer` (the `FullscreenViewer` shell: pan, zoom). **Edit**, in the card or the viewer, opens `/diagram/<id>` in a new tab, or switches to the tab it is already in.
5. **Duplicate** on the card calls `vault.duplicate` and points the block at the copy.
6. Export: Markdown writes `![Title](<name>.assets/diagram-<id>.svg)` and copies the thumbnail; PDF and print show the card with the picture.

## 17. Claude changes the vault (MCP)

A call that replaces a note (`update_note`):

```mermaid
sequenceDiagram
  participant C as Claude
  participant T as MCP tools (main)
  participant P as App window
  participant V as Vault

  C->>T: update_note(id, markdown)
  T->>P: hold the note
  P->>V: save unsaved typing
  P-->>T: held
  T->>P: release
  T->>P: confirm (before and after)
  alt approved within 50 s
    P-->>T: yes
    T->>P: hold the note
    P-->>T: held
    T->>V: write, only if unchanged since the dialog
    T->>P: release, reload, vault changed
    T-->>C: updated
  else cancelled, timed out or client gone
    T-->>C: refused, nothing changed
  end
```

1. The user turns the server on under **MCP** in the sidebar and adds it to Claude with the copied command. It only answers while the app is open. On connect it tells Claude to search the vault straight away when asked about something the user may have saved.
2. Before writing a note, the tool asks the page to **hold** it: unsaved typing is saved and the editor is locked. After the write the page is told to release it, and reads it again.
3. `update_note` and `trash_item` first show a dialog in the app (before and after, or what goes to the trash). No answer in 50 s, Cancel, or a client that hangs up refuses the call. The note is checked again after approval, and nothing is written if it changed.
4. The tool then tells the page the vault changed, so the sidebar refreshes. Tabs of trashed items close.
5. `export_item` opens the Save As dialog; Claude gets the file name only.
6. **Copy link** (a note, diagram or project page, or a sidebar row's menu) copies `central-brain#<notes|diagrams|projects>#<uuid>`. Pasted into Claude, it is passed as the id, so no search is needed. A malformed link, or one whose type does not match the item, is refused and Claude asks for it again.
