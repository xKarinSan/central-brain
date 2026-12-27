# Design v2: theme, logo and refreshed screens

v2 restyles the app. It adds no features and removes none: every control, label, menu and dialog in the current app (as of 30/11/2026) is still there. It is kept as a design reference: its logo and light and dark palette were applied to the app and later replaced by [v3](../v3/README.md), which is the current look.

| Folder | What is in it |
|---|---|
| `screens/` | Every screen in light, plus a `(dark)` copy of each app screen. `00` is the logo sheet and the theme sheet. |
| `theme/theme.css` | The theme: `--cb-*` variables for light and dark, plus the shared component classes used in the mockups. |
| `theme/tokens.json` | The same values as JSON, for tooling or a Tailwind config. |
| `logo/` | App icon (`icon.svg`, dark `icon-dark.svg`, simplified `icon-16.svg`), the bare mark (`mark.svg`, uses `currentColor`), and icon PNGs at 256, 512 and 1024 px. |
| `Central Brain - Design v2.pdf` | All screens in one PDF, light then dark. |

The editable source is the Design v2 canvas in Claude (artboards Logo, Theme, Home, Note, Diagram, Project, Archived, Menus and dialogs; each screen has a Dark mode switch).

## Theme

- **One accent.** Indigo `#4A57D1` (dark `#8F9BF3`) is the brand colour and is used for primary buttons, selection, focus rings and notes.
- **Content types each have one colour**, used only in their small tinted icon tile: notes indigo, diagrams violet `#7A45D3`, projects amber `#B2561A`. Projects had no colour of their own before (they borrowed violet).
- **Warm neutrals** replace Tailwind's `neutral-*` greys: white page, `#F7F7F5` sidebar, `#1F1E1C` text.
- **Type** is Inter for the UI and the editor, JetBrains Mono for code. The editor body moves from 17px to 16px with line height 1.7.
- **Contrast:** all text tokens pass 4.5:1 on their backgrounds in both modes (`text-3`, the lightest, is 5.4:1 on white).
- **Dark mode** is the same variable names with different values: add the class `dark` next to `cb` on the root.

### From today's Tailwind classes to tokens

| Used today | Token |
|---|---|
| `bg-white`, editor background | `--cb-bg` |
| `bg-neutral-50` (sidebar) | `--cb-bg-sidebar` |
| `bg-neutral-100` (hover), `bg-neutral-200` (selected) | `--cb-bg-hover`, `--cb-bg-active` |
| `border-neutral-200` / `-300` | `--cb-border` / `--cb-border-strong` |
| `text-neutral-900` / `-600` / `-500` | `--cb-text` / `--cb-text-2` / `--cb-text-3` |
| `bg-neutral-900` primary buttons, `indigo-600` diagram Export | `--cb-accent` (one primary colour everywhere) |
| `blue-50/600`, `#4f8df7` drop line and selection | `--cb-note-subtle` / `--cb-note`, `--cb-accent` |
| `violet-*` (diagrams and projects) | `--cb-diagram*` for diagrams, `--cb-project*` for projects |
| `amber-500` bookmark star | `--cb-star` |
| `red-*` | `--cb-danger`, `--cb-danger-subtle` |
| `yellow-*` comment highlight and count | `--cb-comment`, `--cb-comment-line`; the count pill becomes accent |

## Logo: the hub

An open ring around a central node, with one line reaching out to a second node. The ring is the vault that holds everything and the line is a diagram edge; at small sizes it reads as a "C". It replaces the default Electron icon.

- Tile colours: indigo (light), periwinkle on ink (dark). The bare mark may be ink, indigo or white.
- Keep clear space of a quarter of the icon on every side. Below 20px use `icon-16.svg`.
- Wordmark: "Central Brain" in Inter Bold, tracking −2.5%, next to the tile.
- Used in the window and taskbar icon, the sidebar header (24px), and the vault-not-found screen.

## What changed from v1, screen by screen

- **Sidebar:** the logo replaces the black "C" tile. Search is a field-style button. Rows have tinted type icons (note, diagram, project), the selected row is bold on `bg-active`, and section headers are quieter.
- **Home:** create cards get an arrow and hover lift; recent note cards drop the empty grey band for a type icon; diagram cards show their project.
- **Note page:** the top bar uses ghost buttons; Comments shows an accent count and is highlighted while the panel is open; the bookmark star uses `--cb-star`. Blocks (contents, toggle, child pages, code, table) share one border and radius language; the selected child page is accent-tinted.
- **Diagram page:** all chrome sits on raised panels with the same radius and shadow; the selected tool is accent-tinted; post-it colours sit on their own row in Background; Line style and Line width are segmented controls. Export is the one primary button.
- **Project and Archived:** lists sit in a single card with hover rows; the Archived filter is a segmented control; the delete dialog uses the danger tokens.
- **Menus and dialogs:** one menu style (raised, 8px radius, large shadow) for export, slash, block, move, link and table-size menus.

Not changed on purpose: Excalidraw's own canvas fonts and shape colours; the default stroke swatches stay as they are so existing diagrams look the same.
