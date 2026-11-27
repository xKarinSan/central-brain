# 01. Foundations: app shell, vault, Home, Archived

## Goal
A running Electron app with a local vault, a sidebar tree, a Home page and an Archived page. Notes and diagrams plug into this shell (docs 02 and 03).

## Design refs
- ![Home](../../designs/v1/01%20-%20Home.png)
- ![Archived](../../designs/v1/04%20-%20Archived%20%28permanent%20delete%29.png)

## Scope / out of scope
In: scaffold, vault storage, index, naming, trash/restore/purge, sidebar, Home, Archived, confirm dialog.
Out: search (Ctrl K is shown but stubbed), sync, multiple vaults, editors themselves, packaging and distribution (deferred, see D19).

## Project scaffold
- electron-vite with `main/`, `preload/`, `renderer/`.
- React 18, TS strict, Tailwind, React Router (hash mode), Zustand.
- `contextIsolation: true`, `nodeIntegration: false`. The renderer only talks to main through a typed `window.api` defined in preload.

## Data & storage
The vault defaults to a `vault` folder inside the app's data folder (`app.getPath('userData')`, pinned to "Central Brain"): `%APPDATA%\Central Brain\vault` on Windows, `~/Library/Application Support/Central Brain/vault` on macOS, `~/.config/Central Brain/vault` on Linux. It is created on first run, so there is no first-run picker. The path can be re-picked from the unavailable screen and is then saved in app settings. The sidebar header shows "Local vault · [path]".

```
<vault>/
  .central-brain/index.json     # cache of all items
  notes/<uuid>/main.md          # frontmatter + markdown
  notes/<uuid>/files/<img>.png  # images (kept on soft delete so restore works)
  notes/<uuid>/<child-uuid>/main.md
  diagrams/<uuid>/main.excalidraw
  diagrams/<uuid>/metadata.json
```

`main.md` frontmatter:
```
---
title: Projects
deleted: true
deletedAt: 2026-11-28T02:08:00+08:00
lastUpdatedAt: 2026-11-28T02:08:00+08:00
---
```

`index.json` (cache; parent info also lives in memory):
```json
{ "a1b2": { "type": "note", "title": "Home", "parent": null, "deleted": false },
  "c3d4": { "type": "note", "title": "Projects", "parent": "a1b2", "deleted": false } }
```
- Files on disk are the source of truth. If the index is missing or stale it is rebuilt at startup from the folder tree and frontmatter.
- Diagram name and deleted state live in `diagrams/<uuid>/metadata.json`, so `main.excalidraw` stays schema-pure and the index is fully rebuildable:
  ```json
  { "name": "untitled", "isDeleted": false, "lastModified": "2026-11-28T02:08:00+08:00", "deletedDate": null }
  ```
  `deletedDate` is `null` unless `isDeleted` is true. A missing or invalid `metadata.json` falls back to name = id, not deleted.
- All writes are atomic (write temp file, then rename).

## Main-process services
- `VaultService`: scan, load/save index, resolve paths, atomic write.
- `NamingService`: `untitled`, then `untitled (1)`, `untitled (2)`... Unique among non-deleted items of the same type.
- `TrashService`: soft delete cascades to all descendants, restore cascades to all descendants, purge is a recursive `fs.rm` after the confirm dialog.
- File watcher (chokidar) to pick up outside edits and refresh the tree.

## IPC contracts
| Channel | Purpose |
|---|---|
| `vault:getTree` | notes tree + diagram list + archived count |
| `vault:create(type, parentId?)` | create item, returns id |
| `vault:rename(id, title)` | |
| `vault:trash(id)` / `vault:restore(id)` / `vault:purge(id)` | |
| `vault:listArchived(filter)` | `all` / `notes` / `diagrams` |
| `vault:revealInFolder(id)` | |
| `dialog:saveAs(defaultName, filters)` | native Save As |

## UI components
- `AppShell`: sidebar + outlet.
- `Sidebar`: brand header, Search (Ctrl K, stub), Home, Notes tree (collapsible, `+`), Diagrams list (`+`), Archived with count badge. The active item is highlighted.
- `HomePage`: title and subtitle, **New note** and **New diagram** cards, Recent notes (cards: title, parent or "N sub-pages", relative edited time, sorted by last edited), Recent diagrams (cards with thumbnail).
- `ArchivedPage`: All / Notes / Diagrams tabs; rows show name, "Was in X / Y · includes N sub-pages" (or "Top-level", "Diagram"), deleted time; hover shows **Restore** and **Delete**. Contents cannot be opened.
- `ConfirmDialog`: "Permanently delete "X"?" with the sub-page count, Cancel and Delete permanently (destructive style).

## User flows
1. **New note**: Home, click New note, create `untitled` (or `untitled (n)`), open the note page.
2. **New diagram**: Home, click New diagram, create a diagram named `untitled (n)` (folder `diagrams/<uuid>/`), open the diagram page.
3. **Open existing**: click it in the sidebar or a Home card.
4. **Restore**: Home, Archived, select row, Restore. The item and all descendants return.
5. **Hard delete**: Home, Archived, select row, Delete, confirm in modal. The item and all descendants are deleted from disk.

## Edge cases
- Restoring a trashed parent also restores all its children/descendants (confirmed by the user). Descendants trashed along with a parent are not listed separately in Archived, so the parent is the only restore entry point for them. A child trashed on its own earlier keeps its own Archived row; if its parent is trashed later, restoring the parent brings it back with the rest of the subtree.
- Name collisions are only checked among non-deleted items.
- Vault folder missing or unreadable: show a re-pick vault screen (this is the only time the folder picker appears).
- External edits to `main.md` frontmatter: watcher refreshes the index.

## Milestones
- [x] Scaffold + preload bridge
- [x] Vault picker + VaultService + index rebuild
- [x] NamingService + create flows
- [x] Sidebar tree
- [x] Home page
- [x] TrashService + Archived page + confirm dialog
- [x] Watcher
- [ ] ~~Packaging smoke test~~ (deferred, see D19)

## Acceptance criteria
- Creating three notes in a row yields `untitled`, `untitled (1)`, `untitled (2)`.
- Trash then restore a page with children brings back the whole subtree.
- Purge removes the folder from disk. Deleting `index.json` and restarting restores the same tree.
- Home and Archived match the designs.
