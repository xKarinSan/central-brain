# Central Brain: frontend plans

Source spec: Notion page "[28/11/2026] Frontend". UI references: `../designs/v1/`.

## Reading order

1. [01-foundations.md](complete/01-foundations.md): app shell, vault/folders, sidebar, Home, Archived
2. [02-notes.md](complete/02-notes.md): Markdown block editor (TipTap)
3. [03-diagrams.md](complete/03-diagrams.md): Excalidraw canvas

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
