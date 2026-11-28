# 02. Notes: logic and content

## Goal

A Notion-like Markdown page editor inside the shell from [01-foundations.md](../complete/01-foundations.md), with child pages, rich blocks, autosave and export.

## Design refs

- ![Note page](../../designs/v1/02%20-%20Note%20page.png)
- ![Menus, dialogs and viewers](../../designs/v1/05%20-%20Notes%20menus%2C%20dialogs%20and%20viewers.png)

## Scope / out of scope

In: page chrome, TipTap editor, all blocks and marks below, child pages, autosave, trash redirect, export.
Out: collaboration, search, backlinks, databases, Notion import.

## Page chrome

- Breadcrumb of ancestors (each clickable, built from the index parent chain) ending in the current title.
- "Saved locally" status, **Export**, **Move to trash**, and a `...` menu: Export..., Show file in folder, Move to trash (red).

## Editor (TipTap)

- **Title**: big heading. Editing it renames the page (frontmatter + index + sidebar).
- **Bubble menu** on selection: Bold, Italic, Underline, Strikethrough, Highlight, Inline code, Link.
- **Slash menu** (`/`, type to filter), "Basic blocks": Text, Page (child), Heading 1-3, Bulleted list, Numbered list, Image, Code, Table.
- **Link**: popover with a URL field and Apply ("A preview card appears if available"). Main process fetches Open Graph data (`link:preview`, cached) and the page shows a preview card (title, description, host, image).
- **Child page**: slash "Page (child)" creates `<parent>/<child-uuid>/main.md` and the parent becomes its parent. It shows as a row in the page. Clicking opens it. Selecting the row shows the hint "Selected . Backspace moves it and its sub-pages to trash".
- **Lists**: ordered and unordered, nested with Tab / Shift-Tab.
- **Image**: upload via picker (also paste and drop), copied to `files/` beside `main.md` and referenced by relative path. A fullscreen button opens the viewer.
- **Code block**: any language (lowlight), language dropdown, **Copy** button. Language `mermaid` adds Code / Preview toggle and Fullscreen.
- **Table**: grid picker up to 5 x 5 with a live "4 rows x 3 columns" label, evenly spaced columns. Cell contents are editable afterwards.
- **Fullscreen viewer** (images and Mermaid): dark overlay, drag to pan, scroll to zoom, zoom % shown, Esc or X to close.

## Markdown round-trip

- GFM through `tiptap-markdown` (remark under the hood).
- Underline and highlight stored as inline HTML (`<u>`, `<mark>`).
- Child page stored as a link line: `[Title](./<child-uuid>/main.md)`.
- Link preview stored as a bare URL paragraph; the card is rendered from cache.
- Tables as GFM tables.
- Round-trip tests (parse, serialize, compare) are required for every block and mark.

## Autosave

Debounce about 1.5 s after the last change, then `note:save(id, markdown)` writes atomically and updates `lastUpdatedAt`. Status goes "Saving..." then "Saved locally". Flush immediately on navigation and window close.

## IPC additions

`note:read(id)`, `note:save(id, markdown, title?)`, ~~`note:createChild(parentId)`~~ (not needed: the slash item reuses `vault:create("note", parentId)`), `note:addImage(id, bytes|path)`, `link:preview(url)`, `note:export(id, 'md'|'pdf')`.

## User flows

1. **Create child page**: in a page, slash, Page (child). The new page opens.
2. **Select page / click child / click parent or ancestor**: navigate by sidebar, in-page row, or breadcrumb.
3. **Soft delete the current page**: Move to trash. The page and all contents are soft deleted. Redirect to the direct parent, or Home if it has no parent.
4. **Soft delete a child page**: select its row and press Backspace or Move to trash. It and its descendants are soft deleted and the user stays on the parent.
5. **Edit**: rename, add blocks and marks as above.
6. **Export**: Export, choose Markdown or PDF, native Save As, file is written there.
   - Markdown: `.md` plus images in a folder beside it.
   - PDF: print-styled render through `webContents.printToPDF`.

## Edge cases

- Pending autosave when trashing: flush first.
- Child page rows pointing at a trashed child are hidden, and reappear on restore.
- Empty title shows "Untitled" as a placeholder, and the name stays as stored.
- Offline link preview: the card falls back to a plain link.
- Image formats: PNG, JPG, GIF, WebP, SVG.
- Mermaid syntax errors show an inline error in Preview, not a crash.

## Milestones

- [x] Open and render a note, page chrome and breadcrumb
- [x] Title rename + autosave
- [x] Marks + bubble menu + links
- [x] Headings, lists, slash menu
- [x] Child pages + trash redirect + Backspace delete
- [x] Images + fullscreen viewer
- [x] Code blocks + Mermaid
- [x] Tables
- [x] Link preview card
- [x] Export (Markdown, PDF)
- [x] Round-trip test suite

## Acceptance criteria

- Every block in design 02 can be created and survives close and reopen unchanged.
- Editing then waiting about 2 s updates `main.md` and `lastUpdatedAt` without a manual save.
- Trashing a page redirects as specified. Restoring brings back its images.
- Exported Markdown opens correctly in another editor. Exported PDF matches the on-screen look.

## As built
Where the finished work differs from the plan, or stops short of it.

- **IPC:** `note:read`, `note:save(id, markdown, title?)`, `note:addImage`, `link:preview`, `note:export` and `vault:revealInFolder` exist. `note:createChild` was not needed: the slash item reuses `vault:create("note", parentId)`. The native Save As dialog is shown by the export handler, so there is no separate `dialog:saveAs`.
- **Images** are served to the page through a `cb-asset://` protocol (D20). The Markdown keeps the relative `files/<name>` path.
- **Tables:** a cell holds one paragraph, so every table can be written as GFM. Enter moves to the cell below and adds a row at the end.
- **Link preview** (D21): applying a new web link in the popover also inserts a card after its paragraph when the page has a preview. Only public web addresses are fetched.
- **Export** (D22): Markdown turns child page links into a plain list of titles; PDF is rendered from a read-only print route.
- **Drag and select** (D23): added after the plan, because blocks could not be repositioned. A grip beside each block (every list item at its own level) drags it; clicking the grip selects it.
- **Design details taken from design 05:** the table size picker, the fullscreen viewer caption, the link popover and the export dialog.

### Known gaps
- The grip drags and selects but has no menu yet (duplicate, turn into, delete).
- A block cannot be dragged out of a table cell or into a list item as a nested block; drops go between top-level blocks.
- No UI to add or remove table rows and columns, or to delete a table (Enter and Tab add rows).
- A link preview card is itself a link, so the mouse always opens it. Only the keyboard selects it, for deleting.
- Pasting a bare URL does not create a card; applying a link in the popover does.
- Image errors (unsupported type, too large) show a browser alert until the app has a toast.
- A Mermaid block always reopens on Preview, and the Code / Preview choice is not saved.
- A note file ends without a trailing newline unless its last block is a table.
