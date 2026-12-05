# 07. Feedback of 5/12/2026

Status: executing. All phases built; what is left is listed under "Still open". Source spec: Notion page "[5/12/2026] Feedback" (Experiments / Learnings / Central Brain). Six items, all from using the app. Plan 06 (web sandbox) gets the same changes where they touch the API or the print path; see "Sandbox demo changes" below. Every API change here must also land in `src/sandbox/api.ts` (D41).

## Scope

In: multi-file and folder import of diagrams, a resizable sidebar, a smoother new-page transition, PDF export of a project with its sub-projects, Notion-style keyboard commands in code blocks, wider gap between list markers and text.
Out: anything not on the Notion page.

## Assumptions to confirm before or while building

These are readings of the Notion page that it does not settle. Items 1, 2, 5 and 6 were confirmed by the user on 5/12/2026.

1. **Folder import nests.** A folder becomes a project named after the folder, with an empty description. Sub-folders become child projects (the page says only "folders"; flattening them would lose the structure). Files directly inside the picked folder go in that project. Folders with no `.excalidraw` files anywhere below them are skipped. Confirmed.
2. **Selecting several files** (not a folder) keeps today's rule: each diagram gets its own auto-created project named after the file (the migration rule of plan 05). It is not one shared project. Confirmed.
3. **Sidebar width:** default 260px as today, minimum 200px (today's narrow width), maximum 520px (2x the default). The width is kept in `localStorage`, like the open/closed state (D36). Double-click on the handle resets to the default.
4. **Project PDF layout:** one PDF, one page per diagram, each page with the project path, the diagram name and the diagram filling the page width (see Phase 4 for how pages are sized). Order is depth-first: the project's own diagrams (by name), then each child project in name order. Child pages show the project path (`Parent / Child`). Trashed diagrams and projects, and everything under a trashed project, are left out.
5. **"Notion key commands for each code block"** means keyboard behaviour inside a code block, not new block types. The set to build is listed in Phase 5. Confirmed.
6. **Marker spacing applies to all block types**, not only lists: the gap between a block's leading marker and its contents, wherever the block has one (bullets, numbers, checkboxes if any, the toggle arrow, the quote bar, the block handle and its menu, the child-page icon, callouts if any). Each level's indentation stays as it is, as in Notion. Confirmed.

## Phase 1: Import several diagrams, or a folder (built)

Files: `main/services/ImportService.ts` (new), `DiagramService.importScene` (optional project id), `shared/api.ts` (`diagram.importMany`, `MAX_IMPORT_FILES`), ipc, preload, `sandbox/api.ts`, `lib/importTree.ts`, `hooks/useImportDiagram.ts`, `components/ImportDiagramMenu.tsx`, `Sidebar.tsx`, `HomePage.tsx`.

- **Picker.** The Import button opens a menu: "Excalidraw files…" (`showOpenFilePicker`, multiple, `.excalidraw` only, with a file input as fallback) and "Folder as a project…" (`<input webkitdirectory>` in every browser and in Electron, one code path; `showDirectoryPicker` was not needed). Other files in a folder, and anything under a dot-folder, are skipped and counted.
- **Call.** The renderer reads the files and sends one tree (`{ files, folders: [{ name, files, folders }] }`); paths never reach main. `ImportService.importMany` creates a project per folder (name unique among its live siblings: `Plans`, `Plans (2)`, empty description, child projects for sub-folders) and imports each file into it. A loose file gets its own project, as a single import does.
- **Failures and limits.** A bad file is skipped and listed; the rest import. A folder with nothing importable below it creates no project. At most 200 files (`MAX_IMPORT_FILES`), checked before anything is read or written; per file `MAX_SCENE_BYTES`. The index is saved by each created item (not once at the end, as first planned).
- **After.** One loose file opens the diagram; a folder opens its project; several loose files open nothing. An alert lists skipped files and why.
- **Tests.** `ImportService.test.ts` (9), `importTree.test.ts` (5), a sandbox `api.test.ts` case.

## Phase 2: Resizable sidebar (built)

Files: `Sidebar.tsx`, `SidebarResizeHandle.tsx` (new), `store/layoutStore.ts`.

- A drag handle on the sidebar's right edge with pointer capture, no text selection while dragging, `role="separator"`, arrow keys (16 px), double-click to reset. Width 200 to 520 px (2x the 260 default), never more than half the window, saved in `localStorage` when a drag ends. The old `min-[700px]` rule is replaced by the clamp. Folding (D36) still works and expanding restores the saved width.
- Tests: clamp, load and save in `layoutStore.test.ts`. Still to check by hand: a drag across the diagram canvas.

## Phase 3: Smoother new-page transition (built)

Measured in the real app (isolated profile, 4 ms sampling): about 15 ms from click to route change, then an empty `<main>` for about 36 ms (a blank flash from Home to the note), the page appearing all at once, the sidebar row popping in, and no field focused.

- The new note's page shows in the same frame: it is known to be empty, so `NotePage` renders it from the tree's title and does not wait for the read. If the file then disagrees (not empty) the page remounts from the file, so nothing is hidden. The `fresh` flag travels in the navigation state and is removed from the history entry at once, so going back or reloading reads the note normally.
- The title is focused with its text selected (no scrolling). The page fades in over 150 ms and the new sidebar row over 200 ms (`page-enter`, `row-enter`; off under reduced motion).
- Diagram pages are unchanged. The sandbox (slower IndexedDB) has not been timed.

## Phase 4: Export a project and its sub-projects as a PDF (built)

Files: `services/projectPdf.ts` (new), `shared/api.ts` (`project.pdfPlan`, `project.exportPdf`, `ProjectPdfPage`), `main/ipc/export.ts`, `main/ipc/pdf.ts`, `pages/PrintProjectPage.tsx` (new, route `/print-project/:id/:scope`), `pages/ProjectPage.tsx`, `store/layoutStore.ts` (`isPrintPath`), `sandbox/api.ts`, `sandbox/printNote.ts`.

- **Entry point.** An "Export PDF" button on the project page (not the sidebar row menu). With sub-projects the dialog offers "PDF with sub-projects" and "PDF of this project only".
- **Order.** The project's own diagrams (by name), then each sub-project in name order, depth first. Trashed diagrams and projects, and everything under a trashed project, are left out. Each page shows the project path (`Root / Alpha`), the diagram name and the diagram.
- **Pages.** One page per diagram. A diagram wider than tall gets a 297 mm wide page and any other 210 mm wide; the height is A4's, or taller when the picture at full width needs it, so nothing splits (a named `@page` per diagram, `preferCSSPageSize`). The diagram always fills the width inside 0.6 in margins. Each diagram is drawn as a PNG the way the PNG export does (longest side capped at 2400 px).
- **Flow.** The PDF is rendered first ("Preparing the PDF..."), then the Save As dialog opens, then the file is written. A project with no diagrams says "This project has no diagrams to export". `CB_DEBUG_PDF=1` logs stage timings.
- **Measured** (15 diagrams, 4.6 MB): about 2.2 to 3.2 s in total. Hidden-window throttling made no measurable difference.
- **Sandbox.** `SandboxHooks.printProject(id, includeChildren)` opens the same route in a hidden frame and the browser's print dialog.
- Tests: `projectPdf.test.ts` (5), a sandbox case. Checked: a real export of a 15-diagram folder gave 15 pages with mixed orientation (page sizes read from the file, not looked at).

## Phase 5: Notion-style commands in code blocks (built)

Files: `editor/CodeBlock.ts`, `editor/codeBlockEdit.ts` (new, pure text edits), `KeepTabInEditor.ts`.

- Built and tested (`codeBlockEdit.test.ts` 13, `CodeBlock.test.ts`): Tab and Shift+Tab indent or outdent every selected line; Enter keeps the line's indentation (the third Enter at the end still leaves the block); Ctrl/Cmd+A selects the code first, then the page; Ctrl/Cmd+/ comments or uncomments with the language's marker (nothing for JSON and other languages without one); Ctrl/Cmd+D duplicates the block.
- Kept from TipTap, not tested here: Ctrl+Alt+C, Backspace at the start, Ctrl+Enter, ArrowDown at the end.
- Related fixes found in use: `KeepTabInEditor` stops Tab leaving the editor (focus moved and the page scrolled up); a scroll guard puts the scroll position back after a Tab; `BlockTypeKeys.ts` adds Notion's Ctrl/Cmd+Shift+0 to 9 shortcuts to change a block's type (not in the original plan; 11 tests).

## Phase 6: Spacing between a block's marker and its contents (built, CSS)

Files: `assets.css`.

- One variable, `--block-marker-gap` (0.6em), on `.note-editor`. Lists draw their own markers (a browser's outside marker has a fixed gap) in a column that ends the gap before the text, which keeps the 1.5em text indent per level; `100.` grows leftwards. The toggle arrow uses the same variable.
- The block grip (`.drag-handle`) has 8 px of padding between it and the block, the same for every block type; it is on the wrapper so the pointer can cross it.
- Quotes have no marker or bar in the CSS, so there was no gap to change. The toggle arrow's old content escape was broken (a control character); it is now `\25B8`.
- The 0.6em and 8 px values are guesses. Still to check by eye against Notion: nested lists three levels deep, a numbered list to 100, a toggle in a list, and a PDF.

## Sandbox demo changes

The sandbox (plan 06) shares the renderer and the services, so phases 2, 3, 5 and 6 reach it with no sandbox code (phase 3 still needs a timing check there, since IndexedDB is slower). Phases 1 and 4 need these sandbox changes, done in the same phase as the desktop work and not left for later:

- **Phase 1, import.**
  - `diagram.importMany` is in `src/sandbox/api.ts` and calls the same `ImportService` as the desktop handler (one `api.test.ts` case). Folder picking uses `<input webkitdirectory>`, which works in all current browsers.
  - The batch cap and per-file size limit apply as on desktop, so a visitor cannot fill IndexedDB with one drop. Check the quota error is shown as a normal import failure.
- **Phase 4, project PDF.**
  - `SandboxHooks` gains `printProject(id, includeChildren)` beside `printNote(id)`. It is implemented in `src/sandbox/printNote.ts` (or a sibling file) the same way: open `/print-project/:id`, wait for `data-print-ready`, then call the browser's print dialog.
  - `exportNote`'s counterpart for projects in `sandbox/api.ts` follows the note's `pdf` case and reports no file name, because the visitor saves from the print dialog.
  - The shared `/print-project/:id` route needs the same `__SANDBOX__`-safe code as `/print/:id`, with no Electron-only calls.
- **Seed vault** (`src/sandbox/seed/`, kept in step by `seed.test.ts`). Done (`scripts/make-seed.mjs`, `seed.test.ts`: a `Sketches` sub-project with two diagrams under `Getting started`, a three-level list and a note on code block keys in the welcome note, and a pointer to Export PDF). Original request: add a small nested project (a parent with a child project and two or three diagrams) so a first-time visitor can try the project PDF export and see sub-projects in the sidebar. Keep the seed small, since it loads on every first visit. Include a code block and a three-level nested list so the new code block commands and the marker spacing are visible straight away.
- **Banner and hidden actions.** Nothing new is desktop-only. If a phase turns out to need a native feature the browser lacks, hide it as the other desktop-only actions are hidden and record it in D41's list of what the sandbox leaves out.
- **Deploy.** The Pages workflow runs the typecheck and tests, so a missing sandbox counterpart for a new API call should fail there. After the last phase, load the deployed site once and run each feedback item by hand, since the tests do not cover pickers or the print dialog.

## Phase 7: Indent any block under the block above (added 5/12/2026, built)

Asked for after the first six: Tab on any block that sits directly below another block makes it a child of that block, one level in. Decided with the user: real nesting (child blocks), not a visual indent.

- **Model.** A `blockIndent` node (`editor/BlockIndent.ts`) holds the children and follows its parent block as a sibling, so every block type keeps its own shape. Because a block can only go under the block directly above it, it ends up at most one level deeper than that block. A block takes its own children with it.
- **Keys.** Tab indents; Shift+Tab moves the block out, and the blocks after it in that indent become its children (as in Notion). Lists, tables and code blocks keep their own Tab (list nesting, cell move, code indent) and are not indented this way. The first block of a page or of an indent cannot be indented, and Tab never leaves the editor.
- **Storage.** `<div data-indent>` then the inner Markdown after a blank line, then `</div>`, like the toggle's `<details>`. Other Markdown tools show the blocks, just without the indent.
- **Also.** CSS indent (1.5em per level) and the block grip skips the holder node. 13 tests in `BlockIndent.test.ts` cover storage, indent, outdent and nesting depth.
- **To record in decisions.md:** the node and its storage format.
- **Sandbox:** nothing to add; it is renderer code.

## Still open

- By-eye checks: marker and grip spacing against Notion, the sidebar drag across a diagram, the code block keys and Ctrl+Shift number shortcuts in the app, the project PDF pages (sizes and counts are checked, the look is not), the sandbox after a deploy (timing of the new-page flow, folder picker, print dialog).
- Decisions to write in `decisions.md`, `docs/architecture.md` and the README (the list below).
- Nothing from this plan is committed yet.

## Order and dependencies

Phases 1, 2, 5 and 6 are independent. Suggested order: 6 (small, visible), 2, 5, 1, 4, then 3 (needs measuring on a working build). Phase 4 benefits from Phase 1 only for test data (an imported folder makes a good fixture). Every phase that adds an API call also updates `sandbox/api.ts` and its test.

## Decisions to record when built

- Folder import nests sub-folders as child projects (assumption 1).
- Sidebar width range and storage (assumption 3).
- Project PDF layout and order (assumption 4).
- The code block command list (Phase 5) and the Ctrl/Cmd+Shift+number block-type shortcuts.
- The indent block and its `<div data-indent>` storage (Phase 7).
- A new note's page shows before it is read, with the `fresh` navigation flag (Phase 3).

## Milestones

- [x] Phase 6 (needs a visual check against Notion): marker spacing for all block types
- [x] Phase 2 (needs a drag check on the diagram page): resizable sidebar
- [x] Phase 5: code block commands
- [x] Phase 1: multi-file and folder import
- [x] Phase 4 (pages not yet looked at): project PDF export
- [x] Phase 3 (notes only; diagrams unchanged): smoother new-page transition
- [x] Phase 7: indent any block under the block above
