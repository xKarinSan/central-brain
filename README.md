# Central Brain

A local-first desktop app that keeps your notes and diagrams in one place, with a Notion-quality editor and an Excalidraw-style canvas. An AI agent harness for ingesting content and chatting with your notes is planned, but it is **not** part of the current work.

## Why

- Notes are scattered across paper, Notion and video/article sources, and they get lost or disorganised.
- Learning sources are diverse (YouTube, Medium, Notion, Hello Interview) and hard to track.

## What it needs to be

- Runs locally on the computer, free to use.
- Notes stored locally, editable in real time, with a UI comparable to Notion.
- Diagrams created interactively on the same canvas workflow.
- Runnable by anyone, not just the author.

## Current focus: the UI (no AI harness yet)

Build the desktop UI first: a Notion-like notes editor plus a diagram canvas over a local vault.

| Area     | Choice                                            |
| -------- | ------------------------------------------------- |
| Shell    | Electron (electron-vite)                          |
| Renderer | React 18, TypeScript (strict), Tailwind, Zustand  |
| Notes    | TipTap, stored as Markdown (`main.md`)            |
| Diagrams | `@excalidraw/excalidraw`, stored as `.excalidraw` |

Plans and design references:

- [docs/plans/README.md](docs/plans/README.md): index of the plan docs (foundations, notes, diagrams)
- [docs/designs/v1/](docs/designs/v1/): UI designs
- [docs/designs/v2/](docs/designs/v2/): restyled UI with a standard theme (light and dark) and the app logo; not built yet
- [docs/decisions.md](docs/decisions.md): decisions made so far

## Later: the agent harness (out of scope for now)

Planned after the UI is in place:

- A DIY AI agent harness (FlightLLM) that runs locally on the desktop.
- Notes generation from URLs: YouTube, Medium, Notion, Hello Interview.
- Searching notes, and starting new chats against them.
- Tools: a sandboxed web browser the user can watch, search/read/write files, and query history.
- Exporting notes in various formats, tracked internally.

## Try it in your browser

A web sandbox runs the real app in your browser with nothing to install: <https://xkarinsan.github.io/central-brain/>. It starts with a few sample notes and a diagram, and your work stays in that browser only (a Reset button starts over). Differences from the desktop app: no link preview cards, no built-in browser (the Browser tab is a paste-in capture pad), PDF export goes through your browser's print dialog, and there is no vault folder on disk. See [docs/plans/complete/06-web-sandbox.md](docs/plans/06-web-sandbox.md). To work on it:

```bash
npm run dev:sandbox      # run the sandbox with hot reload
npm run build:sandbox    # build to out/sandbox
npm run preview:sandbox  # serve that build
npm run seed:sandbox     # regenerate the sample notes in src/sandbox/seed
```

## Run it

Needs Node 22.22 or newer.

```bash
npm install
npm run dev     # start the app
npm test        # unit tests
npm run lint && npm run typecheck
```

The vault lives in the app's data folder (`%APPDATA%\Central Brain\vault` on Windows, `~/Library/Application Support/Central Brain/vault` on macOS).

## Status

Foundations are built: app shell, local vault, sidebar, Home, Archived, and a watcher for outside edits. The note editor and the diagram canvas are next. Packaging as an installer is deferred ([decisions](docs/decisions.md), D19).
