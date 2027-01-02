# Central Brain: frontend plans

Source spec: Notion page "[28/11/2026] Frontend". UI references: `../designs/v1/`.

## Reading order

1. [01-foundations.md](complete/01-foundations.md): app shell, vault/folders, sidebar, Home, Archived
2. [02-notes.md](complete/02-notes.md): Markdown block editor (TipTap)
3. [03-diagrams.md](complete/03-diagrams.md): Excalidraw canvas
4. [04-ui-feedback.md](complete/04-ui-feedback.md): fixes and additions from the 29/1/2026 UI feedback
5. [05-diagram-gaps.md](complete/05-diagram-gaps.md): gaps found using diagrams (30/11/2026): styles, shapes, projects, move and duplicate, mass PDF export (zip)
6. [06-web-sandbox.md](complete/06-web-sandbox.md): a browser version on GitHub Pages for end-user feedback: the real services on an IndexedDB filesystem shim, a seeded demo vault, feedback through a GitHub issue form (built and deployed)
7. [07-feedback-5-12.md](complete/07-feedback-5-12.md): built, from the 5/12/2026 feedback: multi-file and folder diagram import, resizable sidebar, smoother new-page transition, project PDF export, code block key commands, marker spacing for all blocks, indenting any block

8. [08-video-block.md](complete/08-video-block.md): built: a YouTube video block with snapshots (saved as images) and timestamped notes, also shown in the read-only preview and exports

9. [09-tabs.md](complete/09-tabs.md): tabs so several notes, diagrams and projects stay open

10. [10-website-capture.md](complete/10-website-capture.md): built: a mini browser tab where the user drags a rectangle over a website and copies it, or writes it into a new page, as note blocks with images and videos kept; a paste-in capture pad in the web sandbox

11. [11-chrome-sign-in.md](complete/11-chrome-sign-in.md): built, not yet checked end to end: a Chrome extension passes a site's login from the user's own Chrome to the browser tab, since Google refuses to sign in inside the app

12. [12-note-diagram-bridge.md](complete/12-note-diagram-bridge.md): built and checked: a diagram block inside a note (new, existing or a copy) that opens in its own tab; a new diagram made in a page goes in a project named after the page

13. [13-mcp-server.md](complete/13-mcp-server.md): built, not yet tried from Claude itself: a local MCP server in the Electron app so the user's own Claude (Code, Desktop) can search, read, create and edit notes and create diagrams from Mermaid, instead of a built-in chat on a Claude subscription

14. [14-copy-link.md](complete/14-copy-link.md): built: a Copy link button for notes, diagrams and projects (`central-brain#<type>#<id>`), understood by the MCP server

15. [15-releases-and-auto-update.md](complete/15-releases-and-auto-update.md): built, not yet released: a `v<a.b.c>` tag publishes a Windows installer and the web sandbox, and installed copies update themselves

## Stack (decided)

Electron + electron-vite, React 18, TypeScript (strict), Tailwind, Zustand, TipTap (notes), `@excalidraw/excalidraw` (diagrams).

## Glossary

- **Vault**: the local folder holding all notes and diagrams.
- **Note / page**: a Markdown file (`main.md`) in its own UUID folder; may have child pages.
- **Diagram**: a folder holding `main.excalidraw` and `metadata.json`.
- **Soft delete ("Move to trash")**: item is flagged deleted, hidden from the tree, shown in Archived, restorable.
- **Hard delete**: removed from disk permanently, only from Archived.

## Clarifications (confirmed by the user)

- "Creates a new 'page' in the same markdown file" means creating a child page.
- The diagram flow uses **New diagram**, not "New notes".
- Trash redirect: go to the direct parent; if there is no parent, go to Home.
- Diagram text styling is native Excalidraw only.
- UI feedback (04): "sidebar toggle" means a toggle block in notes; comments are inline and stored in a sidecar file; "changing of blocks" means Turn into; bookmarks live in a sidebar section.

## Spec coverage checklist

| Notion key process                                   | Doc                    |
| ---------------------------------------------------- | ---------------------- |
| Create note (untitled / untitled (n))                | 01 + 02                |
| Create child page                                    | 02                     |
| Select page, click child, click parent/ancestor      | 02                     |
| Soft delete current page / child page                | 02 (+ 01 TrashService) |
| Restore / hard delete page                           | 01                     |
| Edit page (title, blocks, marks, autosave)           | 02                     |
| Export page (Markdown, PDF)                          | 02                     |
| Create / select diagram                              | 01 + 03                |
| Soft delete / restore / hard delete diagram          | 01 + 03                |
| Edit diagram, export (.excalidraw, .png)             | 03                     |
| Internal designs (folder layout, index, frontmatter) | 01                     |

Second spec: Notion page "[29/1/2026] UI feedback".

| UI feedback item                                | Doc |
| ----------------------------------------------- | --- |
| Comments                                        | 04  |
| Changing of blocks (Turn into)                  | 04  |
| Table of contents                               | 04  |
| Toggle block ("sidebar toggle")                 | 04  |
| Arrows (`->` to `→`, `=>` to `⇒`)               | 04  |
| Bookmarking pages (sidebar section, many pages) | 04  |
| Links on selected text, removable, not embedded | 04  |
| Links on Excalidraw diagrams                    | 04  |
| Excalidraw export missing nodes                 | 04  |
| Excalidraw cursor not visible when inserting    | 04  |
