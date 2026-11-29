# 03. Diagrams: logic and content

## Goal
An Excalidraw-based diagram page in the shell from [01-foundations.md](01-foundations.md), saved as `.excalidraw`, with a custom UI matching the designs.

## Design refs
- ![Diagram page](../../designs/v1/03%20-%20Diagram%20page.png)
- ![Diagram menus](../../designs/v1/06%20-%20Diagram%20menus.png)

## Scope / out of scope
In: embedded canvas, custom toolbar and properties panel, images, rename, trash, export, thumbnails.
Out: tables, links, slash menu, code/Mermaid blocks, fullscreen viewer (these are note-only), collaboration, libraries.

## Page chrome
- Home button, editable diagram name (updates `name` in `metadata.json`; the folder stays `diagrams/<uuid>/`).
- Status text "Saved . <name>".
- **Move to trash** and primary **Export** button at top right.

## Canvas
Embed `@excalidraw/excalidraw` and hide its default menus through `UIOptions`. Build custom chrome:
- **Top toolbar**: hand, select, rectangle (2), arrow (3), line (4), text (5), image (6), eraser (7), with number shortcuts. Select is active by default.
- **Left properties panel**: stroke swatches, background swatches, font size S/M/L/XL, text align horizontal and vertical.
- **Bottom left**: zoom out / percent / zoom in. Next to it: undo and redo.
- **Items** (all draggable and resizable): shapes (squares, rectangles) with text inside, connected by lines and arrows; free text containers; images.
  - Shape text: horizontal and vertical alignment, size varies; the shape grows if text exceeds it.
  - Text container: Tab indents a line.
  - Images: upload from computer, or paste from clipboard (Ctrl V anywhere on the canvas).
- **Insert image menu** (toolbar 6): "Upload from computer" (PNG, JPG, GIF, WebP, SVG) and "Paste from clipboard".

### Text styling: native only (confirmed by the user)
Use only the text features Excalidraw already has: font family, size and alignment. No custom text renderer and nothing added through `customData`. The B / I / S / U row in design 03 is a known gap from the spec and is not a v1 task. Drop it from the panel, or leave it out when building.

## Persistence
- File schema is the `.excalidraw` JSON: `type`, `version`, `source`, `elements`, `appState`, `files`. Serialize with `serializeAsJSON`.
- `diagram:save` runs debounced (about 1 s) from `onChange`. Ignore changes that only touch viewport (scroll, zoom).
- Name and deleted state are kept in `diagrams/<uuid>/metadata.json` (see 01). Saving the scene also updates `lastModified` there.

## IPC additions
`diagram:read(id)`, `diagram:save(id, json)`, `diagram:export(id, 'excalidraw'|'png')`, `diagram:thumbnail(id)`.

## User flows
1. **Create**: Home, New diagram, create `untitled` or `untitled (n)`, open the diagram page.
2. **Select**: click an existing diagram in the sidebar or Home.
3. **Soft delete**: Move to trash, the file is flagged deleted, redirect to Home.
4. **Restore** and **hard delete**: from Archived, see 01. Hard delete removes the `diagrams/<uuid>/` folder from disk.
5. **Edit**: add shapes, text, arrows and images; rename in the top bar.
6. **Export**: Export menu with `.excalidraw` (editable scene file) or PNG image (whole canvas, transparent background), then native Save As.

## Home thumbnails
`exportToSvg` of the scene, cached per diagram and refreshed on save, used by the Recent diagrams cards.

## Edge cases
- Large pasted images: cap file size or downscale; store in the `files` map.
- Corrupt or non-Excalidraw JSON: show an error and offer "Show file in folder".
- Save pending at navigation or close: flush first.
- Empty canvas export: disable Export or export a blank PNG with a notice.

## Milestones
- [x] Embed canvas, load and save
- [x] Custom top toolbar and shortcuts
- [x] Properties panel (stroke, background, size, align)
- [x] Zoom and undo/redo controls
- [x] Images (upload + clipboard)
- [x] Rename + Move to trash
- [x] Export (.excalidraw, PNG)
- [x] Home thumbnails

## Acceptance criteria
- A diagram saved, closed and reopened looks identical.
- The saved file opens in excalidraw.com.
- Toolbar, panel and menus match design 03 and 06 (except the known text-style gap).
- Trash, restore and purge behave as in the Foundations plan.

## Delivered notes
- No separate rename call: the name travels with `diagram:save(id, json, name?, thumbnail?)`, like notes.
- `diagram:export` takes the PNG bytes from the renderer (Excalidraw draws them); `.excalidraw` copies the saved file.
- Excalidraw's own UI is hidden by CSS; undo/redo send its keyboard shortcut because it has no call for them.
- Excalidraw's fonts are served from the app (`excalidrawFonts` in `electron.vite.config.ts`), since the CSP blocks the CDN.
- Images over 25 MB are refused; PNG/JPG/WebP over 2000 px are scaled down.
