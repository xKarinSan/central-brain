# 04. UI feedback: notes and diagram fixes

## Goal

Cover every item from the Notion page "[29/1/2026] UI feedback": eight additions to notes and two fixes (plus links) for diagrams. Builds on [02-notes.md](02-notes.md) and [03-diagrams.md](03-diagrams.md).

## Clarifications (confirmed by the user)

- "Sidebar toggle" means a **toggle block** (collapsible content) in notes. It does not mean collapsing the app sidebar.
- Comments are **inline**, anchored to selected text, and stored in a **sidecar file** in the vault so the Markdown stays clean.
- "Allowing the changing of blocks" means **Turn into**: converting a block's type.
- Bookmarks appear in a **"Bookmarks" section in the sidebar**, support many pages, and have a bookmark button in each page's top bar.
- Links added to selected text are **not embedded** (no preview card) and can be removed.

## Scope / out of scope

In: arrows, Turn into, toggle block, table of contents, links on text, comments, bookmarks, links on diagram elements, diagram export fix, diagram caret fix.
Out: comment authors, mentions or sync; comments on diagrams; bookmark folders; collapsing the app sidebar.

## Notes

### 1. Arrows

A small `Arrows` extension added to `baseExtensions()` (`src/renderer/src/editor/extensions.ts:20-48`) with two input rules:

- `->` becomes `→`
- `=>` becomes `⇒`

Not applied inside code blocks or inline code. Backspace straight after the replacement undoes it (TipTap `undoInputRule`). Saved as the Unicode character. Do not add `@tiptap/extension-typography`: it also rewrites quotes, `(c)` and more.

### 2. Turn into

One shared list of block types: Text, H1 to H3, Bulleted list, Numbered list, Quote, Code, Toggle. It reuses the commands in `slashItems.ts` (`setParagraph`, `setHeading`, `toggleBulletList`, and so on) without the `deleteRange` step. Two entry points:

- **Grip menu**: clicking the grip (`blockHandle.ts:101-103`, which today only selects the block) opens a menu with Turn into, Duplicate and Delete. `BubbleToolbar.shouldShow` hides on a `NodeSelection` (`BubbleToolbar.tsx:72`), so the menu is separate from the toolbar.
- **Bubble toolbar**: a "Text" dropdown at the left that shows the current block type.

### 3. Toggle block

Use `@tiptap/extension-details` (Details, DetailsSummary, DetailsContent). Add a "Toggle" slash item and a Turn into target. No input rule: `>` plus space already makes a quote.

Markdown: a custom serializer writes

```
<details><summary>Title</summary>

inner markdown

</details>
```

Open or closed is view state and is not saved. It loads back through the `html: true` path plus a `parse.updateDOM` hook, like `CodeBlockNode.ts:39-48`. Add round-trip cases to `roundTrip.test.ts`: nested lists, a code block inside, an empty toggle. Toggles are not allowed inside table cells.

### 4. Table of contents

An atom block node `tableOfContents`, inserted from a "Table of contents" slash item. It shows a live list of the page's H1 to H3 headings (indented by level); clicking an entry scrolls to the heading. Saved as a paragraph containing exactly `[TOC]`, recognised on load by a high-priority `parseHTML` rule on `<p>` (the pattern in `ChildPageNode.ts:22-37`). Markdown export keeps `[TOC]`; the PDF route (`PrintPage`) renders the list.

### 5. Links on selected text

- The link form in `BubbleToolbar.tsx:53-62` stops calling `addPreviewCard` (`:61`), so adding a link to text never creates a card. Cards still come from the bare-URL flow.
- Add a **Remove link** button and **Ctrl+K** to open the form for the selection.
- Making a link on text was the only way to create a preview card, so cards now come from **pasting a bare web address into an empty paragraph** (`PasteLinkCard.ts`). A bare-URL paragraph still loads as a card.
- Hovering a link shows a small popover with Open, Edit and Remove. Open uses the existing path: `window.open` (`NotePage.tsx:124-130`) then `shell.openExternal` (`src/main/index.ts:36-40`).

### 6. Comments

- **Storage**: `notes/<uuid>/comments.json`:
  `{ threads: [{ id, anchor: { quote, prefix, suffix }, resolved, comments: [{ id, body, createdAt }] }] }`.
  Anchors are the quoted text plus about 30 characters of context either side, re-found on load. Threads that cannot be found go to an "Orphaned" group in the panel instead of being deleted.
- **Editor**: a ProseMirror decoration plugin highlights anchored ranges. It is not a mark, so `main.md` is untouched. Positions are mapped through transactions while editing, and anchors are re-captured on save.
- **UI**: a Comment button in the bubble toolbar starts a thread. A right-side panel, toggled from the page top bar with a count badge, supports reply, edit, delete and resolve or reopen. Clicking a highlight focuses its thread.
- **Main**: `NoteService.readComments(id)` and `saveComments(id, json)` using `atomicWrite`. Trash, restore and purge already work per folder. A `comments.json` change from outside refreshes the panel only. Exports ignore comments.

### 7. Bookmarks

- **Storage**: `.central-brain/bookmarks.json`, an ordered list of item ids (notes and diagrams). Kept in the vault, not in `settings.json`, because the ids belong to the vault and `saveSettings` overwrites the whole object (`src/main/ipc/vault.ts:140`).
- **Store**: `bookmarks` and `toggleBookmark(id)` in `vaultStore.ts`.
- **Sidebar**: a "Bookmarks" section above Notes (`Sidebar.tsx:129`), hidden when empty. Rows look like Notes rows. Drag to reorder; a star button on the row (shown on hover) removes the bookmark.
- **Top bars**: a star button on the note and diagram pages.
- **Trash**: trashed items are hidden from the section and return on restore. Purge removes the id.

## Diagrams

### 8. Links on elements

- Add a Link section to the custom properties panel for the one selected shape: an address field with Apply, and Remove link, which sets the element's `link` to `null`. It is the app's own field rather than Excalidraw's popover, so it does not depend on how that popover is drawn. Only web and mail addresses are accepted, since those are what the app can open.
- **Fix a confirmed bug**: Excalidraw opens `about:blank` and sets the URL afterwards, so the window handler (`src/main/index.ts:36-40`) denies it and the link never opens. Pass `onLinkOpen` to `<Excalidraw>`: call `preventDefault()`, then open http(s) and mailto links through the existing `window.open` path.
- Add a `will-navigate` guard in main so a local link cannot navigate the app window away.

### 9. Exported diagram missing nodes

Code: `runExport`, `DiagramPage.tsx:450-479`. First reproduce it: export a diagram with shapes, arrows, text and an image, and open the PNG in a light and a dark viewer. Likely causes, in order:

1. **Transparent background.** `exportBackground: false` makes the default `#1e1e1e` strokes and text invisible in dark viewers, leaving only the pastel fills. Fix: export with a background (`exportBackground: true`, `viewBackgroundColor: '#ffffff'`) and update the dialog text at `DiagramPage.tsx:63`.
2. **`exportScale: 2` has no effect** in `exportToBlob`. Use `getDimensions: (w, h) => ({ width: w * 2, height: h * 2, scale: 2 })`.
3. **Fonts in the packaged build.** Check `font-src` in the CSP (`index.html:9`) against the `file://` font path (`assets.ts:6-9`).

Record the confirmed cause under Delivered notes.

### 10. Cursor not visible when inserting text

Reported: the text caret is **white** on the white canvas while inserting text. Nothing in `src/renderer` or Excalidraw's CSS sets `caret-color`, so the cause is not found by reading code. Step one is to inspect the `textarea.excalidraw-wysiwyg` in dev tools and see which computed colour the caret takes. Either way the caret should not depend on it: set it explicitly. Excalidraw's text box also inherits the stroke colour and opacity and starts very narrow with `overflow: hidden`. Add to `assets.css`, near `:283-289`:

```css
.cb-diagram .excalidraw-wysiwyg {
  caret-color: #1e1e1e !important;
  min-width: 2px;
}
```

plus a faint outline while editing. Check with light and dark stroke colours and low opacity. Confirmed by the user to be the text caret, not the mouse pointer.

## IPC additions

Added to `src/shared/api.ts` first:

- `note:comments:read(id)`, `note:comments:save(id, json)`
- `bookmarks:list()`, `bookmarks:set(ids)`

## Edge cases

- A comment's text is edited or deleted from outside the app: the thread goes to Orphaned.
- A bookmarked item is trashed, restored or purged (see 7).
- The user types `[TOC]` as plain text in another app's Markdown: it becomes a table of contents on load. Accepted.
- Toggle pasted into a table cell: unwrap to its summary text.
- `->` typed in a URL: the rule only fires on the typed characters, so pasted URLs are unaffected.

## Milestones

- [x] 1. Diagram bugs: export, caret, link opening (needs a manual check in `npm run dev`)
- [x] 2. Arrows
- [x] 3. Links on selected text (no card, remove, hover popover)
- [x] 4. Turn into and the grip menu
- [x] 5. Toggle block
- [x] 6. Table of contents
- [x] 7. Bookmarks
- [x] 8. Diagram link button
- [x] 9. Comments

## Acceptance criteria

- Each note feature survives save, close, reopen and Markdown export.
- `->` and `=>` become `→` and `⇒`, and Backspace undoes them.
- Turn into changes the block type from both entry points without losing text.
- A toggle, table of contents and links round-trip through `main.md`.
- A link added to selected text never creates a preview card and can be removed.
- Comments highlight their text, persist in `comments.json`, and leave `main.md` unchanged.
- Bookmarks persist per vault, reorder, and follow trash and restore.
- An exported PNG shows every node in light and dark viewers.
- The text caret is visible on the canvas with the default stroke colour.
- A diagram link can be added, opened in the system browser, and removed.

## Delivered notes

- **Cards** (item 5): making a link on text was the only way to create a preview card, so cards now come from pasting a bare web address into an empty top-level paragraph (`PasteLinkCard.ts`). The unused card-position code was removed.
- **Turn into** (item 2): `blockTypes.ts` resets the block to a paragraph (which lifts it out of a list or quote) and then applies the new type, so one path serves the grip menu and the toolbar dropdown. The grip menu is a flat list under a "Turn into" heading, not a submenu.
- **Toggle** (item 3): the title is plain text, so marks are dropped when a block becomes a toggle. The grip attaches to the whole toggle and to the blocks inside it, not to the title or the content wrapper. PDF export prints every toggle open.
- **Bookmarks** (item 7): the list lives in `.central-brain/bookmarks.json`. A trashed item keeps its place in the file but is not listed, so restoring brings it back; a purged one is dropped the next time the list is saved. Rows are removed with a star button shown on hover, not a right-click menu.
- **Comments** (item 6): the stored text of each thread is refreshed 1.5 s after an edit and when a comment changes, so a thread is still found after the text around it moved. A thread whose text is gone is shown under "Text not found" and is never deleted automatically. Deleting commented text and then undoing does not bring the highlight back until the note is reopened.
- **Diagram link** (item 8): an address field in the properties panel, not Excalidraw's own popover. Only web and mail addresses are accepted.
- **PNG export** (item 9): the transparent background and the ignored `exportScale` are fixed. These were the likely causes, found by reading the code, and have not been confirmed against the original report. If nodes are still missing, check the packaged-build fonts next (`assets.ts`, CSP `font-src`).
- **Caret** (item 10): the white caret was not traced to a cause. It is now set explicitly to `#1e1e1e`.
- Not checked by hand: none of this has been run in the app window. Typecheck, 354 tests and `npm run build` pass.
