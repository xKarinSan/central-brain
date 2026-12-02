# 05. Gaps found while using diagrams

Source spec: Notion page "[30/11/2026] Area of improvements identified (1)". The diagram items come first because they limit diagram quality and usability, notes included.

## Scope
In: Excalidraw import, stroke styles, ellipse and diamond, sticky notes on diagrams, diagram projects (with migration of older vaults), re-parenting and duplicate for notes and diagrams, mass PDF export as a zip, app sidebar toggle.
Out: text to diagram, Mermaid to Excalidraw, MCP server for diagrams (a later harness task).

## Decisions made with the user
- **Diagrams and notes stay separate.** Projects hold diagrams only; note pages keep nesting through `parent`.
- **"Notes" on diagrams are post-it notes**, not note pages. They behave like a normal shape (move, resize, recolour, text inside) and look like a literal post-it.
- **Mass PDF export** produces a single `.zip` whose contents follow the folder tree mirroring the page tree:
  ```
  <parent_folder>/
    main.pdf                 (the parent)
    <child_folder>/
      main.pdf               (that child)
      <grandchild_folder>/main.pdf
    <other_child_folder>/main.pdf
  ```

## Assumptions to confirm while building
- When a diagram has no `projectId` (vaults made before projects existed), it gets its own auto-created project named after the diagram (so "Roadmap" gets a project "Roadmap"). One project per legacy diagram, not a shared bucket.
- Zip entries use the page titles made file-safe, with ` (n)` added when siblings collide, ignoring case. Trashed children are skipped. Confirmed and built (D35).
- A sticky note is a schema-pure rectangle with bound text (preset yellow fill, rounded corners, hand-drawn off, a slight tilt, a post-it colour set), so `.excalidraw` files stay valid elsewhere (D6, D13). No `customData`. Built as described (D32). Excalidraw has no shadow or folded corner, so "literal" means colour, square shape and tilt.
- A diagram project is a separate concept, not a note.

## Phase 1: Diagram editor quality
Files: `diagram/scene.ts`, `DiagramChrome.tsx`, `DiagramPage.tsx`.
- Stroke style (solid, dashed, dotted) and stroke width in `StylePatch`, `applyStyle`, `styleView` and `PropertiesPanel`; applies to shapes and arrows.
- Ellipse and diamond tools: `ToolId`, `TOOL_KEYS`, the `TOOLS` array, shortcuts.
- Sticky note tool: a toolbar entry that creates the preset shape, with a few post-it colours in the properties panel.
- Excalidraw import: `diagram.import` channel (`shared/api.ts`, then `ipc`, then preload), a file picker, validation through `parseScene`, a fresh uuid, name from the file name. Embedded `files` kept; bad files show an error.
- Tests: `scene.test.ts` for the new style and tool logic, `DiagramService.test.ts` for import (including a file from excalidraw.com).

## Phase 2: Diagram projects
- Model: each diagram's `metadata.json` gains `projectId` (source of truth, per D8 and D15). Projects live in `projects/<uuid>/metadata.json` with `{name, description, parent, isDeleted, ...}`; `index.json` caches them and stays rebuildable. Projects nest, like notes in the sidebar.
- **Backward compatibility (migration).** `metadata.json` files without `projectId` must keep loading. On the first scan (`scanDiagrams`), each diagram lacking one gets a new project with a generated uuid, named after the diagram's `name`, and that project's id is written into the diagram's metadata through `atomicWrite`. Names go through `NamingService`, so two diagrams with the same name get `Name` and `Name (2)`. The migration is idempotent, never touches the `.excalidraw` scene, leaves unknown fields in old metadata alone, and also covers diagrams that appear later from outside edits (`VaultWatcher` rescans) and imports. A `projectId` pointing at a missing project is treated the same way. Renaming the diagram later does not rename its project.
- `VaultTree.projects`; the sidebar shows a Diagrams section as a folder tree.
- Project page or panel: name and description editing.
- Trash rules follow D9, D14 and D17: trashing a project stamps its contents with one shared `deletedAt`.
- Tests: `VaultService`, `TrashService`, `VaultWatcher` rescans, and a fixture vault in the old layout (no `projectId`) that loads, migrates once and does not change on a second scan.

## Phase 3: Move (re-parent) and duplicate
Applies to notes, diagrams and projects.
- **Move notes.** `VaultService.move(id, newParentId)`: move the folder, drop the link from the old parent's `main.md`, add one to the new parent (`childLinks.ts`), refuse a target inside the node's own subtree, update the index.
- **Re-parent diagrams.** A diagram's parent is a project: moving sets `projectId` in its `metadata.json` (the `.excalidraw` file is untouched). Projects can also be moved under other projects, with the same cycle check. This lifts the "Diagrams cannot have a parent" rule in `createItem` for projects only; a diagram's parent can never be a note. New diagrams are created in the currently selected project, or in a new project named after the diagram if none is selected.
- **Sidebar drag and drop**, copying the `BookmarksSection` pattern: dropping a note onto a note row makes it a child, a root target makes it top-level; dropping a diagram onto a project row moves it there; a "Move to" menu action as the non-drag route. Notes and diagrams cannot be dropped on each other's tree.
- **Duplicate.** `VaultService.duplicate(id)` copies the whole subtree with new uuids, titled "<name> copy". Notes: rewrite child links to the new ids, copy `files/` and `comments.json`. Diagrams: copy the scene, `files`, thumbnail and `metadata.json` (new uuid, same project, fresh `lastModified`, not deleted). Projects: copy the project and every live diagram and sub-project inside it. A duplicate is never a trashed item.
- Duplicate action in the sidebar row menu and the page menu. This supersedes the child-page duplicate refusal in D28 for whole-page duplication (the block-level rule stays).
- Tests: distinct uuids across the subtree, links pointing at the new ids, a duplicated diagram is independent of its original, move rejects cycles, diagram move leaves the scene file byte-identical.

## Phase 4: Mass PDF export
- Extend `renderNotePdf` (`ipc/pdf.ts`) to run for a note and each live descendant, then pack the results into one zip laid out as the tree above. The zip is written to the path chosen in the native Save As dialog; paths never reach the renderer (D22).
- Zip library: `fflate` (small, pure JS, maintained; D35). The zip is built in memory by `buildZip` in `services/pdfTree.ts` and written to the path chosen in the Save As dialog, so no temp folder is used. The dialog's default name is the exported page's title.
- `ExportDialog`: "Include child pages" option for PDF. Off keeps today's single-PDF behaviour.
- Progress and per-page failures: a failed page is skipped and listed in the result, and the export does not abort.
- Tests: the entry-path builder (tree layout, name collisions, file-safe names, trashed children skipped) as pure functions, and a zip round trip that unpacks to the expected paths.

## Phase 5: App sidebar toggle
- Collapse and expand the app sidebar like Notion: a button in its header, Ctrl+\ (Cmd+\), and a slim strip with an expand button when folded. The choice is kept in `localStorage` (not in settings) and the sidebar is open by default. No animation and no peek on hover (D36).
- Records a new decision: D24's "sidebar toggle" was the toggle block; this is the app sidebar.

## Order and dependencies
1 first (quality). 2 and 3 are independent of each other; 3's duplicate covers projects, so do 2 first. 4 and 5 are small and can go in any order.

## Milestones
- [x] Phase 1: styles, shapes, sticky note, import
- [x] Phase 2: diagram projects and old-vault migration
- [x] Phase 3: move and duplicate (notes, diagrams, projects)
- [x] Phase 4: mass PDF export (zip)
- [x] Phase 5: sidebar toggle
