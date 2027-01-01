# Plan 14: copy a link to a note, diagram or project, for Claude

**Status: built (D53).** Checked in the running app with an MCP client; not yet tried by pasting into Claude Code. Source: Notion page "[1/1/2027] Adding a 'copy link' for each page/browser".

As built: Copy link on the diagram header is always icon only, and that header now drops its labels below 1600px and moves the toolbar down below 1000px (were 1180 and 860), because the actions ran under the toolbar.

## Context

To point Claude at one particular page, the user has to describe it and Claude has to search. Two pages with similar titles make that ambiguous. A **Copy link** button puts an exact reference on the clipboard, and the MCP server (plan 13) understands it.

## The link

```
central-brain#<item_type>#<actual_id>
```

- `item_type` is `notes`, `diagrams` or `projects` (plural, as in the spec; the code's `ItemType` is singular).
- `actual_id` is the item's UUID.
- It is text for Claude, not a URL: clicking it opens nothing.

One module, `src/shared/itemLink.ts`, both writes and reads it, so the app and the server cannot drift:

- `itemLink(type, id)` returns the string.
- `parseItemLink(text)` returns `{ type, id }`, or `null` if it is not exactly the format (surrounding spaces are trimmed).

## App

A new `CopyLinkButton` (like `BookmarkButton`) writes the link with `navigator.clipboard.writeText` and shows "Copied" for about 2 s, or "Could not copy" if the write fails.

| Place | File |
| --- | --- |
| Note top bar, beside Bookmark | `pages/NotePage.tsx` |
| Diagram header, beside Bookmark (icon only when narrow) | `pages/DiagramPage.tsx` |
| Project page button row, beside Duplicate | `pages/ProjectPage.tsx` |
| Sidebar "..." menu of every row | `components/RowMenu.tsx` |

The sidebar entry goes beyond the spec: it copies a link without opening the item.

The web sandbox has no MCP server, so the button is hidden there.

## MCP server

**Links work wherever an id does.** The `tool()` wrapper in `src/main/mcp/tools.ts` turns a link into its bare id for `id`, `parent_id`, `project_id`, `note_id` and `diagram_id` before the tool runs, so no tool changes and bare ids keep working.

**A bad link is refused.** Nothing is read or written, and the error tells Claude to ask the user to use Copy link again and paste the result:

- text starting `central-brain` that does not match the format (wrong type word, missing part, cut-off id);
- a type that does not match the item (`#notes#` with a diagram's id).

A well-formed link to something that is not in the open vault gets the usual "There is no item with id ..." error, plus a hint that it may belong to another vault. Trashed items behave as they do today.

**Claude is told about the format.** Add to `INSTRUCTIONS` in `server.ts`: a `central-brain#...` string names one item, so read it directly (`get_note`, `get_diagram`, `get_project`) without searching; if it is malformed, ask the user to paste it again, and do not guess.

**New tool, `get_project`.** `id` returns the name, description, parent project, sub-projects and diagrams. Without it a project link can only be listed (`list_items`), which gives neither the project's name nor its description.

## Build order

1. `itemLink.ts` and its tests.
2. Server: id resolving, errors, instructions, `get_project`. Tests in `server.test.ts`: each type by link, a malformed link, a wrong type, and a write tool given a bad link changes nothing.
3. `CopyLinkButton` and the four places.
4. Check in the running app: copy each type, paste into Claude Code, including two notes with the same title.
5. Docs: `docs/key-processes.md`, `docs/architecture.md`, a decision (D53) in `docs/decisions.md`.

## Not included

- Links to a part of a page (a block or heading). "More in depth parts" is read here as child pages, which have their own link.
- Clickable links that open the app (a `central-brain://` protocol).
- Turning a pasted link inside a note into a page link.
