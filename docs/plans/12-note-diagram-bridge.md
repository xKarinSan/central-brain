# Plan 12: bridging notes and diagrams

**Status: built and checked in the running app by the user.** Where the build differs from the text below: the new diagram's project is made from the renderer (`editor/diagramInPage.ts`, with `vault.create` and `project.update`) instead of a `DiagramService.createInPage` IPC call; the `diagramRefs` index cache is not built (nothing reads it; `shared/diagramLink.ts` parses refs on demand); the card has Edit and Duplicate buttons instead of a _Replace diagram_ menu entry; the link form is `diagram:<uuid>` and there is no "Used in" list. See D48.

## Context

Notion spec "[19/12/2026] Bridging between notes & diagrams". Notes and diagrams are separate today, so writing a technical doc that needs a diagram means switching between two kinds of item. A page should be able to hold diagrams among its other blocks. Projects stay. The overall file path system does not change.

## What the spec asks for

1. Notes and diagrams can sit under the same page.
2. A diagram is edited as usual.
3. A diagram can be duplicated into each page that needs it.
4. A page stores many blocks, including diagrams. A diagram block opens in another tab and is edited from there.
5. Projects are still needed.

Processes:

- **New diagram** (from Home or a project): no change.
- **New diagram inside a page**: a new project is made, named after the page; its root mimics the page.
- **Existing diagram into a page**: the diagram stays in its project; the page only refers to it.
- Deleting a page leaves its diagrams alone, and the other way round.

## Proposed design

### A diagram block in a note

- New TipTap node `diagramBlock` (`DiagramNode.ts` for schema and Markdown, `DiagramBlock.tsx` for the view), like the child page and video blocks.
- **Stored** as a link alone in a paragraph: `[Title](diagram:<uuid>)`. It is plain Markdown that other tools show as a link; the file layout does not change (spec note). A Markdown round trip test goes in `roundTrip.test.ts`.
- **Read-only in the page.** The card is a preview: no canvas, no selecting or moving shapes. It shows the diagram's cached `thumbnail.svg`, its name and its project.
- **Click opens a viewer modal**, like an image does (`FullscreenViewer.tsx`): the diagram large and read-only, with pan and zoom. The modal has an **Edit** button that opens the diagram in a new tab (`/diagram/:id`) and closes the modal. Editing happens only there, with the existing canvas, so "edit as usual" needs no new editor.
- The modal draws the saved scene with Excalidraw in view mode (`viewModeEnabled`), or the exported SVG if that is lighter; decide when building step 3.
- **Missing or trashed** diagram: the card shows "Diagram in trash" (with Restore) or "Diagram not found", never an error. Nothing is deleted from either side (spec: deleting is independent).
- Slash menu: **Diagram** with two choices, _New diagram_ and _Existing diagram…_ (a picker like `MoveDialog` / the search dialog, listing live diagrams).
- Block menu on the card: View, Edit in new tab, Duplicate here, Replace diagram, Remove from page (removes the block only).

### Three ways a diagram gets into a page

| Action                                           | Result                                                                                                                                                                                                                  |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| _Existing diagram_                               | An association only: the block refers to the diagram by id. Nothing is moved or copied; the diagram stays in its project and can be shown in many pages. Editing it (in its own tab) changes it everywhere it is shown. |
| _Duplicate here_ (block menu, a separate action) | Uses `VaultOperations.duplicate` (already in plan 05) into the same project, then the block refers to the copy. The copy is independent. This is the spec's "duplicated into each page".                                |
| _New diagram_                                    | See below.                                                                                                                                                                                                              |

### New diagram inside a page

1. Main `DiagramService` gets `createInPage(pageId)`: it creates a project named after the page, then the diagram in it (`createItem('diagram', projectId)`).
2. The block is inserted and the diagram opens in a new tab.
3. The project is a **normal project**: no link back to the page, no special metadata, no special behaviour. The user can rename, move, trash or delete it like any other, and renaming the page does not rename it.
4. Another new diagram in the same page goes into the project of the diagram most recently added to that page, if that project is still live; otherwise a new project named after the page is made.

### Index and links

- `IndexEntry` gets no new item type. A note's references to diagrams are found when the note is read (`diagram:<uuid>` links), and cached in `index.json` as `diagramRefs: string[]` on the note so Home and search do not parse every file. Files stay the source of truth (D8): the index is rebuilt from them.
- A diagram's metadata does not list pages that use it. A "Used in" list on the diagram (backlinks) is a possible later addition; it can be computed from the cached refs.
- Moving a diagram to another project, duplicating it, or trashing it never rewrites notes (the id does not change).
- Hard delete of a diagram leaves the blocks as "Diagram not found".
- Export: Markdown export writes the diagram as an image of the thumbnail (`files/<name>.svg` copied into the exported folder) with the name as alt text; PDF export draws the diagram's SVG in place; the read-only preview shows the card. Project PDF export is unaffected.

### Tabs and navigation

- Only the modal's **Edit** button (and the block menu's _Edit in new tab_) opens `/diagram/:id`, through the existing `openTab` path. No new route.
- If the diagram is already open in a tab, **Edit** switches to that tab instead of opening a second one.
- A tab for a trashed diagram already shows the trashed state; unchanged.

### Web sandbox

- Same node and card (the sandbox has the real services on an IndexedDB shim). Seed vault gets one note embedding a seeded diagram so the demo shows it.

## Files

**New:** `src/renderer/src/editor/DiagramNode.ts`, `DiagramBlock.tsx`, `DiagramViewer.tsx` (the read-only modal, reusing the `FullscreenViewer` shell), `DiagramPicker.tsx`; `src/main/services/diagramRefs.ts` (+ test): parse and write `diagram:<uuid>` links.

**Changed:**

- `editor/extensions.ts`, `slashItems.ts`, `BlockMenu.tsx` (turn into / menu entries), `roundTrip.test.ts`.
- `src/main/services/NoteService.ts`, `VaultService.ts` (index `diagramRefs`, rebuild), `DiagramService.ts` (`createInPage`), `VaultOperations.ts` (duplicate returns the id for the block).
- `src/shared/api.ts`, `src/preload/index.ts`, `src/main/ipc/vault.ts`: `diagram.createInPage`, `diagram.preview` (name, thumbnail, state) for the card.
- `ExportService.ts`, `exportMarkdown.ts`, `PrintPage.tsx`: how the block is exported.
- `src/sandbox/api.ts`, seed.
- Docs on completion: `architecture.md` (data on disk, "How notes are stored" row), `key-processes.md` (new process), `decisions.md` (D48+).

## Build order

1. `diagramRefs` parse and write, with tests.
2. `DiagramNode` schema and Markdown round trip.
3. Card view with preview, the read-only viewer modal with its Edit button, missing and trashed states.
4. Picker and slash command for an existing diagram; _Duplicate here_ in the block menu.
5. `createInPage` and the page's project.
6. Index `diagramRefs` and rebuild.
7. Exports and print.
8. Sandbox, seed and docs.

## Tests

Round trip of the link line (title with brackets, alone in a paragraph, inside a list or table stays text, inside a code fence untouched); ref parsing; `createInPage` reuses the page's project and creates a new one after it is trashed; page delete and diagram delete leave each other alone; index rebuild finds refs; duplicate stays in the same project; export of a missing diagram does not throw.

## Open questions for the user

1. **Link form.** `diagram:<uuid>` is simple and stable. A relative path (`../../diagrams/<uuid>/main.excalidraw`) would make the link work in other Markdown tools but would break if a note is a child page at a different depth.
2. Should a diagram show a **Used in** list of the pages that embed it?

## Not in this plan

Inline diagram editing (the page only ever shows a read-only view); embedding a note in a diagram; embedding a whole project; live-updating the card while the diagram tab is being edited (it refreshes on tab focus).
