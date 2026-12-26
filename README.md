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

## Connect your Claude (MCP server)

Central Brain has an MCP server, so your own Claude can search, read and write your vault. It is part of the app: there is nothing extra to start. It is off until you turn it on, and it answers only while the app is open.

1. Start the app with `npm run dev`.
2. Click **MCP** at the top of the sidebar and tick **Run the MCP server**. It stays on for later starts.
3. Press **Copy command** and run it in a terminal. It looks like this, with your own token:

   ```bash
   claude mcp add --transport http central-brain http://127.0.0.1:41714/mcp --header "Authorization: Bearer <token>"
   ```

   This adds the server for the folder you run it in. Add `--scope user` after `add` to have it in every folder.

4. In Claude Code, run `/mcp` to check that `central-brain` is connected, then ask for something like "list my notes".

Replacing a note or moving something to the trash opens a dialog in Central Brain. You have 50 seconds to approve it. The token lets a program read and write your vault, so do not share or commit it. What Claude reads is sent to Anthropic.

### Claude Desktop

This route has not been tried yet. Claude Desktop's config file starts local commands rather than connecting to an address, so it needs the third-party [mcp-remote](https://github.com/geelen/mcp-remote) bridge, which is given your token. Press **Copy token**, add this to `claude_desktop_config.json` (on Windows in `%APPDATA%\Claude`, on macOS in `~/Library/Application Support/Claude`), and restart Claude Desktop:

```json
{
  "mcpServers": {
    "central-brain": {
      "command": "npx",
      "args": [
        "mcp-remote",
        "http://127.0.0.1:41714/mcp",
        "--no-oauth",
        "--header",
        "Authorization:${AUTH_HEADER}"
      ],
      "env": { "AUTH_HEADER": "Bearer <token>" }
    }
  }
}
```

### If it does not connect

- Check that the app is open and the box is still ticked.
- "Missing or wrong token" or a 401: after **New token**, remove the old entry with `claude mcp remove central-brain` and add it again.
- "Port 41714 is in use": close the other program, or another copy of Central Brain. To use another port, close the app and change `mcp.port` in `settings.json` in the app's data folder.

## Status

Foundations are built: app shell, local vault, sidebar, Home, Archived, and a watcher for outside edits. The note editor and the diagram canvas are next. Packaging as an installer is deferred ([decisions](docs/decisions.md), D19).
