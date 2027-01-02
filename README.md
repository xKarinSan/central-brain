# Central Brain

A local-first desktop app that keeps your notes and diagrams in one place, with a Notion-like editor and an Excalidraw canvas. Your own Claude can search, read and write the vault through a built-in [MCP server](#connect-your-claude-mcp-server).

## Why

- Notes are scattered across paper, Notion and video/article sources, and they get lost or disorganised.
- Learning sources are diverse (YouTube, Medium, Notion, Hello Interview) and hard to track.

## What it needs to be

- Runs locally on the computer, free to use.
- Notes stored locally, editable in real time, with a UI comparable to Notion.
- Diagrams created interactively on the same canvas workflow.
- Runnable by anyone, not just the author.

## What it does

- **Notes** saved as plain Markdown: child pages, images, tables, code with Mermaid preview, toggles, table of contents, link preview cards, YouTube video blocks with snapshots and timestamped notes, comments, block drag and multi-select.
- **Diagrams** on an Excalidraw canvas, grouped into projects, with `.excalidraw` import. A note can show a diagram as a block.
- **Around them:** tabs, search (Ctrl/Cmd+K), bookmarks, move and duplicate, a trash with restore, dark and light mode.
- **Export:** notes to Markdown or PDF (with child pages, as a zip), projects to PDF, diagrams to `.excalidraw` or PNG.
- **Capture from websites:** a built-in browser tab copies parts of a page into a note. For sites that refuse to sign in there, a [Chrome extension](extension/chrome/README.md) passes the login across.

| Area     | Choice                                              |
| -------- | --------------------------------------------------- |
| Shell    | Electron (electron-vite)                            |
| Renderer | React 18, TypeScript (strict), Tailwind, Zustand    |
| Notes    | TipTap, stored as Markdown (`main.md`)              |
| Diagrams | `@excalidraw/excalidraw`, stored as `.excalidraw`   |

## Documentation

- [docs/architecture.md](docs/architecture.md): how the app is put together and what is on disk
- [docs/key-processes.md](docs/key-processes.md): the main flows, step by step
- [docs/decisions.md](docs/decisions.md): decisions made and why
- [docs/plans/README.md](docs/plans/README.md): index of the plan docs
- [docs/designs/](docs/designs/): UI designs ([v3](docs/designs/v3/README.md) is the current look)

## Not built

- AI inside the app. There is no built-in chat or agent loop; the MCP server lets your own Claude do that work (D49).
- Note generation from URLs (YouTube, Medium, Notion, Hello Interview).
- macOS and Linux installers. Only Windows is released.

## Try it in your browser

A web sandbox runs the real app in your browser with nothing to install: <https://xkarinsan.github.io/central-brain/>. It starts with a few sample notes and diagrams, and your work stays in that browser only (a Reset button starts over). Differences from the desktop app: no link preview cards, no built-in browser (the Browser tab is a paste-in capture pad), no MCP server, PDF export goes through your browser's print dialog, and there is no vault folder on disk. See [plan 06](docs/plans/complete/06-web-sandbox.md). To work on it:

```bash
npm run dev:sandbox      # run the sandbox with hot reload
npm run build:sandbox    # build to out/sandbox
npm run preview:sandbox  # serve that build
npm run seed:sandbox     # regenerate the sample notes in src/sandbox/seed
```

## Install it (Windows)

Download `central-brain-<version>-setup.exe` from the [latest release](https://github.com/xKarinSan/central-brain/releases/latest) and run it. The installer is unsigned, so Windows SmartScreen may warn: choose **More info**, then **Run anyway**. The app updates itself after that: when a new version has downloaded, press **Restart to update** in the sidebar, or just close the app.

## Release a version

Push a tag. It becomes the version number, publishes the installer and redeploys the web sandbox. A push to `main` only runs the typecheck and tests.

```bash
git tag v1.0.1
git push origin v1.0.1
```

See [plan 15](docs/plans/complete/15-releases-and-auto-update.md), including the one-time GitHub setting it needs.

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

## License

See [LICENSE.md](LICENSE.md).
