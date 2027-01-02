# Plan 06: Central Brain web sandbox

Status: built, tested and deployed to <https://xkarinsan.github.io/central-brain/>. Source: the user's request for a browser version to gather end-user feedback and a wider audience. Since 2/1/2027 it deploys from a version tag ([plan 15](15-releases-and-auto-update.md)).

## Context

Central Brain is an Electron-only app that runs from source (D19: no installer). To show it to more people and get feedback from end users, it needs a version anyone can open in a browser with no install. Decisions from the user:

- **Hosting:** GitHub Pages (repo `xKarinSan/central-brain`, served at `https://xkarinsan.github.io/central-brain/`), deployed by a GitHub Action.
- **Persistence:** each visitor's vault is saved in their own browser (IndexedDB). It survives a reload, there is no server, and a "Reset sandbox" button clears it.
- **Feedback:** a "Send feedback" button opens a pre-filled GitHub issue form.
- **First visit:** a seeded demo vault, so people see the features right away. No analytics and no landing page for now.

**Approach: reuse the real services, swap the filesystem.** The renderer talks only to the typed `window.api` (`src/shared/api.ts`). The main-process services (`src/main/services/*`) depend only on a small part of `fs/promises` (`access, constants, mkdir, readdir {withFileTypes}, readFile, writeFile, rename, rm, stat, copyFile, cp`), plus `path`, `crypto.randomUUID` and `process.pid` (in `atomicWrite.ts`). So the sandbox build:

1. aliases `fs/promises`, `path` and `crypto` to browser shims,
2. runs the same `VaultService`, `NoteService`, `DiagramService`, `SearchService` and the other services in the page,
3. puts an in-page `window.api` in place of the preload bridge.

The renderer code stays almost unchanged, and the vault format and its rules (naming, trash cascade, search, move and duplicate) stay identical to the desktop app.

The Electron build is not affected. Every sandbox addition is either in new files or behind a build-time `__SANDBOX__` flag, which is `false` in the Electron build so that code is left out of it.

## Options considered and the tradeoffs

An Electron app cannot run in a browser as it is: the renderer is plain web code, but the main process needs Node and the operating system. Four ways to bridge that were compared:

1. **Replace `window.api` with a new browser implementation.** Rewrite all 31 calls and the rules behind them.
2. **Keep the real services and replace the filesystem underneath.** Alias `fs/promises`, `path` and `crypto` to browser versions backed by IndexedDB; a thin `window.api` forwards to the unchanged services.
3. **A hosted cloud desktop or VM** running the real Electron app. Most faithful, but it costs money per session, is slow to start and does not suit a free public demo.
4. **WebAssembly or WebContainers** running Node in the page. Works, but heavy to set up for little gain over option 2.

Options 1 and 2 are the real candidates:

|                     | 1. Swap `window.api`                          | 2. Swap the filesystem                                                   |
| ------------------- | --------------------------------------------- | ------------------------------------------------------------------------ |
| Work to start       | Reimplement every service call                | Write one `fs` shim, then reuse the services                             |
| Fidelity to desktop | As close as the rewrite; behaviour can differ | Same code, so same naming, trash cascade and search                      |
| Keeping in step     | Every service change made twice               | A service change reaches the web build automatically                     |
| Main risk           | The two versions drift apart                  | Shim gaps (missing calls, wrong error codes) break a service in odd ways |
| Storage design      | Free (e.g. a database with queries)           | A file tree, because the services expect folders and files               |
| Performance         | Can be tuned for the browser                  | Each call goes through a file layer; fine for a demo-sized vault         |
| Bundle size         | Light                                         | Heavier: services and shim ship in the page                              |
| Testing             | New tests for new code                        | Existing service tests apply, plus a shim-versus-real-`fs` test          |
| Best when           | The web version becomes its own product       | The web version is a demo of the desktop app                             |

## Decision

**Option 2.** The sandbox is a demo of the desktop app, not a separate product, so staying faithful and keeping one copy of the logic matter more than speed or storage design. The risk it adds, shim gaps, is contained by the shim contract test (Verification 1), and `VaultWatcher` and `LinkPreviewService`, the two services that cannot run in a browser, are left out.

Revisit if the web version later needs accounts, sync or server storage: option 1 is the better base for a real product.

Other decisions in this plan, and why:

- **GitHub Pages:** free, no extra account, deployed by an Action. A static site is all the sandbox needs, since there is no server.
- **IndexedDB, not memory only:** work survives a reload, which matters for first impressions. Cost: data is private to one browser profile, and clearing site data erases it (the banner says so).
- **GitHub issue form, not a hosted form:** free and no backend, and feedback lands where the code is. Cost: users need a GitHub account.
- **Seeded vault:** visitors see the features at once instead of an empty app. Cost: the seed must be kept in step with the vault format.
- **Link cards off, PDF through the print dialog:** both are limits of the browser, not choices. Faking them (a proxy, a PDF library) would add a server or a second renderer for a demo.
- **No analytics or landing page for now:** not chosen by the user; can be added later without changing the design.

## Scope

In: a browser build of the existing app on GitHub Pages; storage in the visitor's browser; a seeded demo vault; a feedback button that opens a GitHub issue; Markdown, PDF, `.excalidraw` and PNG export; a build-time flag that keeps the Electron build unchanged.
Out: accounts, a server, sync between devices or browsers, sharing or collaboration, link preview cards, analytics, a landing page, the agent harness, and an installer (D19 stands).

## Decisions made with the user

- **Hosting:** GitHub Pages, deployed from a GitHub Action.
- **Storage:** IndexedDB in the visitor's browser, with a "Reset sandbox" button.
- **Feedback:** a pre-filled GitHub issue form. No hosted form.
- **First visit:** a seeded demo vault.
- **Not now:** analytics and a landing page (the user did not pick them).

## Assumptions to confirm while building

- The shims for `fs/promises`, `path` and `crypto` are enough for every service except `VaultWatcher` and `LinkPreviewService`. The shim contract test (Verification 1) proves it; any service that needs more gets a shim method, not a code change.
- Link preview cards stay off in the sandbox, because browsers block cross-site fetches (CORS) and D21 rules out a proxy.
- PDF export goes through the browser's print dialog, and "PDF with child pages" is hidden.
- The path package is `pathe` or `path-browserify`, whichever is smaller and keeps `relative` and `isAbsolute` working; chosen when building.
- The vault is private to one browser profile. Clearing site data erases it, which the banner says.

## Phases

Steps 1 to 4 build the engine; 5 to 8 the user-facing parts; 9 and 10 ship it.

1. Phase 1 (steps 1 to 3): build target, filesystem shim, sandbox `window.api`.
2. Phase 2 (steps 4 and 5): note images and hiding desktop-only actions.
3. Phase 3 (steps 6 to 8): banner, feedback and reset; tab sync; seeded vault.
4. Phase 4 (steps 9 and 10): deploy workflow and docs.

## Milestones

- [x] Phase 1: sandbox build runs the real services on the shim, with tests
- [x] Phase 2: images show; desktop-only actions hidden
- [x] Phase 3: banner, feedback and reset, tab sync, seeded vault
- [x] Phase 4: deployed to GitHub Pages

## Built differently from the plan

- **Tests run as two vitest projects** (`vitest.config.ts`): the services-on-the-shim tests (`api.test.ts`, `seed.test.ts`) get the `fs`, `path` and `crypto` aliases, everything else keeps Node's. One `npm test` runs both.
- **PDF export reports "canceled"**, not "saved": the browser gives no way to know whether the visitor saved the PDF from the print dialog, so the page just stops saying "Preparing the PDF...".
- **The sidebar always has a "Send feedback" button** (not only after the banner is dismissed).
- **The deploy gate has no `npm run lint`.** Lint already fails on `main` with two react-refresh errors (`ExportDialog.tsx`, `MoveDialog.tsx`); gating on it would block every deploy. Add it back once they are fixed.
- **Tab sync is skipped in the print frame**, and when the browser blocks IndexedDB (memory only), since there is nothing shared to sync.
- **Excalidraw's CDN font fallback is blocked** by the page's policy and logs console errors. Only the font the page uses (Excalifont) is needed, and it loads from our own files, so this is noise, not a fault.
- A `@source` line in `assets.css` was needed so Tailwind finds the renderer's classes when the build is rooted in `src/sandbox`.

## Checked in a real browser

Chrome, driven by a script (not committed), against the built page served under `/central-brain/`: the seed loads; an edit survives a reload; the note image loads from a `blob:` URL; Mermaid renders; search finds diagram words; the Excalidraw canvas loads with its font; Markdown export downloads (a zip, since the note has an image); a second tab sees a note made in the first; the feedback link carries only version, browser and page kind; Reset restores the seed; the print page reaches `data-print-ready` in a hidden frame. Not checked: the native print dialog itself, Firefox and Safari, and the deployed site.

## Changes since (plan 07, 5/12/2026)

Plan 07 added API calls and a print route. Each is mirrored in the sandbox, so the table in step 3 is now missing these rows:

- `diagram.importMany`: calls `ImportService` on the shim (folders become projects). Folder picking uses `<input webkitdirectory>`.
- `project.pdfPlan` and `project.exportPdf`: the plan comes from `planProjectPdf`; the export calls `SandboxHooks.printProject(id, includeChildren)`, which opens `#/print-project/<id>/<all|own>` in a hidden frame and then the browser's print dialog (`printNote.ts` now exports `printNote` and `printProject`). Like notes, it reports "canceled", since the visitor saves from the dialog.
- The Api is now 34 calls, not 31 (the "31 calls" figure above was true when written).
- The seed vault now has a `Sketches` sub-project (two diagrams) and a three-level list, so the project PDF and nesting can be tried on a first visit. `seed.test.ts` and the hooks in `api.test.ts` were updated for `printProject`.
- Not yet checked in a real browser: the folder picker, the project print dialog (Chrome honours the per-page `@page` sizes; other browsers may not), and the timing of the new-page flow on IndexedDB.

## Layout

New folder `src/sandbox/` (named so it is not confused with the renderer's existing `tsconfig.web.json`):

```
src/sandbox/
  index.html        own CSP: img-src 'self' data: blob:  (no cb-asset:)
  main.ts           boot: open storage → seed if empty → window.api = createSandboxApi() → import renderer main
  fs.ts             fs/promises shim: in-memory tree, write-through to IndexedDB
  idb.ts            tiny IndexedDB wrapper (one object store, key = path)
  path.ts           re-export of a POSIX path implementation (`pathe` or `path-browserify`)
  crypto.ts         export const randomUUID = () => globalThis.crypto.randomUUID()
  api.ts            createSandboxApi(): Api, wiring the real services (mirrors src/main/ipc/vault.ts open())
  download.ts       save a Blob through a temporary <a download>
  printNote.ts      PDF export through a hidden iframe on #/print/<id> + browser print dialog
  seed/             real vault files (notes/, diagrams/, projects/, .central-brain/bookmarks.json)
  seed.ts           copies seed/ into the fs on first boot (import.meta.glob ?raw / ?url)
  tabs.ts           BroadcastChannel sync between tabs
vite.sandbox.config.ts
tsconfig.sandbox.json
.github/workflows/deploy-sandbox.yml
.github/ISSUE_TEMPLATE/sandbox-feedback.yml
docs/plans/06-web-sandbox.md   (this plan)
```

## Steps

### 1. Build target

- Move the `excalidrawFonts()` plugin out of `electron.vite.config.ts` into a shared file (e.g. `config/excalidrawFonts.ts`). Both configs import it.
- `vite.sandbox.config.ts`:
  - `root: src/sandbox`, `base: '/central-brain/'`, `outDir: out/sandbox`.
  - Same `@renderer` and `@shared` aliases, same `react()`, `tailwindcss()` and `excalidrawFonts()` plugins.
  - Aliases `fs/promises` → `src/sandbox/fs.ts`, `path` → `src/sandbox/path.ts`, `crypto` → `src/sandbox/crypto.ts`.
  - `define`: `__SANDBOX__: true`, `__APP_VERSION__` (from package.json), `__COMMIT__` (`GITHUB_SHA`, or `dev`), and `process.pid: 0`.
- `electron.vite.config.ts`: renderer `define: { __SANDBOX__: false }`. Declare these globals in `src/renderer/src/env.d.ts`.
- Scripts: `dev:sandbox`, `build:sandbox`, `preview:sandbox`. Add `typecheck:sandbox` (on `tsconfig.sandbox.json`: `src/sandbox`, `src/renderer/src`, `src/shared` and the service files it imports, with DOM and Node types) to `typecheck`.
- `HashRouter` (`src/renderer/src/main.tsx`) already avoids the GitHub Pages SPA 404 problem, so no router change is needed.

### 2. Filesystem shim (`src/sandbox/fs.ts`, `idb.ts`)

- An in-memory `Map<path, {kind: 'file' | 'dir', data?: Uint8Array, mtime}>`, loaded whole from IndexedDB at boot. Reads are synchronous underneath.
- Implement exactly the calls and options the services use:
  - `readFile(p)` returns bytes; `readFile(p, 'utf8')` returns a string.
  - `readdir(p, { withFileTypes: true })` returns Dirent-like objects.
  - `stat` returns `isFile()`, `isDirectory()`, `mtime` and `size`.
  - `rm({ recursive, force })`, `cp({ recursive })`, `mkdir({ recursive })`, `rename`, `copyFile`, `access`, `constants`.
- Errors carry Node `code`s (`ENOENT`, `EEXIST`, `ENOTDIR`, `ENOTEMPTY`), because services branch on `err.code` (e.g. `VaultOperations.ts:20`).
- Each write goes to memory first, then to IndexedDB in a serialised queue. `rename` of a `.tmp` (from `atomicWrite.ts`) becomes one IDB transaction.
- Expose `readBytesSync(path)` for the image resolver (step 4), `onWrite(listener)` for tab sync, and `reset()`.
- Call `navigator.storage.persist()` at boot. If IndexedDB is unavailable (some private modes), fall back to memory only and show a notice in the banner (step 6).

### 3. Sandbox `window.api` (`src/sandbox/api.ts`)

Build the services on the vault root `/vault` the same way `open()` does in `src/main/ipc/vault.ts`: `new VaultService('/vault')`, `await init()`, then `TrashService`, `NoteService`, `DiagramService`, `ProjectService`, `VaultOperations`, `BookmarkService`, `SearchService`. Do not import `VaultWatcher` (chokidar) or `LinkPreviewService` (uses `net` and `dns`).

| Api call                                                                                                                                                                                                  | Sandbox behaviour                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| vault.* (tree, home, create, trash, restore, purge, move, duplicate, listArchived, search), note.read/save/addImage/readComments/saveComments, diagram.read/save/thumbnail/import, project._, bookmarks._ | Call the same service methods the IPC handlers in `src/main/ipc/vault.ts` and `export.ts` call (e.g. `diagrams.importScene`).                                                                                                                                             |
| vault.getStatus / pickFolder                                                                                                                                                                              | Always `{ state: 'ready', path: 'Browser storage' }`.                                                                                                                                                                                                                     |
| vault.onChanged                                                                                                                                                                                           | Fires when another tab changed the vault (step 7) or after Reset.                                                                                                                                                                                                         |
| vault.revealInFolder                                                                                                                                                                                      | No-op. The button is hidden in the sandbox (step 5).                                                                                                                                                                                                                      |
| link.preview                                                                                                                                                                                              | Returns `null`. Browsers block cross-site fetches (CORS), and D21 rules out a fetch proxy. The URL stays a plain link.                                                                                                                                                    |
| note.export `md`                                                                                                                                                                                          | `ExportService` writes into `/export-tmp/` on the shim. If the note has images, zip that folder with `fflate` (reuse `buildZip` in `pdfTree.ts`); otherwise download the `.md` alone. Then clear the temp folder.                                                         |
| note.export `pdf`                                                                                                                                                                                         | `printNote.ts`: a hidden iframe loads `#/print/<id>`, waits for `document.body.dataset.printReady === '1'` (the signal `src/main/ipc/pdf.ts` waits for, 20 s timeout), then calls `iframe.contentWindow.print()`. The user saves the PDF from the browser's print dialog. |
| note.export `pdf-zip`                                                                                                                                                                                     | Not offered in the sandbox (hidden, step 5).                                                                                                                                                                                                                              |
| diagram.export                                                                                                                                                                                            | `.excalidraw`: download the scene JSON. `png`: download the bytes the renderer already makes.                                                                                                                                                                             |
| app.getInfo                                                                                                                                                                                               | `{ name, version: __APP_VERSION__, platform }`, with the platform guessed from `navigator`.                                                                                                                                                                               |

Results use the existing `ExportResult` (`{ status: 'saved', fileName }`), so the export notices in `NotePage` and `DiagramPage` work unchanged.

### 4. Note images

`src/renderer/src/lib/assetUrl.ts` returns a `cb-asset://` URL, which the browser cannot load. Add a pluggable resolver: `setAssetResolver(fn)`, with the current `cb-asset` behaviour as the default. The sandbox installs a resolver that:

- finds the file with `notes.imagePath(id, name)` (synchronous),
- reads it with `readBytesSync`,
- returns `URL.createObjectURL(new Blob([bytes], { type }))`, cached per path and revoked when the file changes.

Nothing else in `ImageBlock.tsx` or `PrintPage` changes.

### 5. Hide what has no meaning on the web (`isSandbox` from `src/renderer/src/lib/sandbox.ts` = `__SANDBOX__`)

- "Show in folder" in `DiagramPage.tsx:168` and any note equivalent.
- "PDF with child pages" in `ExportDialog.tsx`.
- Rename the export labels where it helps (e.g. "PDF (print dialog)").
- `VaultGate.tsx`'s re-pick screen cannot appear in the sandbox, because the status is always ready.

### 6. Sandbox banner, feedback and reset (in `AppShell.tsx`, sandbox only)

- A slim strip, styled with the existing `--cb-*` tokens (D38), so it works in light and dark mode. It says: "You're trying Central Brain in your browser. Your work is saved in this browser only." It has three actions:
  - **Send feedback**: opens `https://github.com/xKarinSan/central-brain/issues/new?template=sandbox-feedback.yml&labels=sandbox-feedback&version=…&browser=…&page=…`. Only the version, the commit, the browser and the page type (note, diagram, home) are filled in, never any note content.
  - **Reset sandbox**: the existing `ConfirmDialog`, then `fs.reset()`, a reseed and a reload.
  - **Get the desktop app**: a link to the README's "Run it" section.
- The strip can be dismissed, and that choice is kept in `localStorage` like D36. When it is dismissed, a small feedback button stays in the sidebar footer.
- `.github/ISSUE_TEMPLATE/sandbox-feedback.yml` is a GitHub issue form with these fields:
  - what you were trying to do,
  - what happened or what you liked,
  - a rating from 1 to 5,
  - "would you use the desktop version?",
  - version, browser and page (pre-filled from the URL).

### 7. Multiple tabs

Each tab holds its own in-memory index, so two open tabs could overwrite each other.

- `tabs.ts` posts on a `BroadcastChannel` after every write.
- The other tab reloads the shim from IndexedDB, rescans the vault (the same path `VaultWatcher` uses, see `VaultService` near line 339), and emits `'changed'` through `onChanged`.
- This reuses the outside-edit handling the renderer already has (D18).

### 8. Seeded demo vault (`src/sandbox/seed/`)

- Make the seed with the desktop app itself, pointed at a fresh empty vault, then copy the folder in. That keeps the format genuine. It holds:
  - a "Welcome to Central Brain" note: slash menu, headings, toggle, `[TOC]`, a code block, a Mermaid block, an image, a comment thread and a "Send feedback" call to action;
  - one child page;
  - a project with a diagram: shapes, a post-it and arrows bound to pivots (D40);
  - one bookmark.
- `seed.ts` copies the folder into `/vault` with `import.meta.glob` (text files as `?raw`, images as `?url`, then fetched). This runs only when IndexedDB holds no vault. `VaultService.init()` then rebuilds `index.json`, which can always be rebuilt.

### 9. Deploy (`.github/workflows/deploy-sandbox.yml`)

**Replaced by [plan 15](15-releases-and-auto-update.md) (D54):** the workflow is now `release.yml`, and the sandbox deploys on a `v<a.b.c>` tag, not on a push to `main`. It ships together with a Windows installer, so D19 no longer holds. The steps below are as first built.

- Runs on push to `main` and on `workflow_dispatch`, with `permissions: pages: write, id-token: write`.
- Steps: `actions/setup-node` with Node 22, `npm ci --ignore-scripts` (skips the Electron download in `postinstall`), `npm run lint`, `npm run typecheck`, `npm test`, `npm run build:sandbox`, `actions/upload-pages-artifact` for `out/sandbox`, `actions/deploy-pages`.
- One-time manual step for the user: Settings → Pages → Source: "GitHub Actions".

### 10. Docs

- `README.md`: a "Try it in your browser" link at the top, and a sandbox section (data stays in your browser; what differs from the desktop app).
- `docs/architecture.md`: a "Sandbox build" section with a small diagram: renderer → sandbox api → services → fs shim → IndexedDB.
- `docs/decisions.md`: D41, covering the sandbox approach, IndexedDB storage, link cards off, PDF through the print dialog, GitHub issue feedback, the seed vault, and D19 still standing for installers.
- `docs/plans/README.md`: lists plan 06 in the reading order.

## Critical files

- New: everything under `src/sandbox/`, `vite.sandbox.config.ts`, `tsconfig.sandbox.json`, `config/excalidrawFonts.ts`, `.github/workflows/deploy-sandbox.yml`, `.github/ISSUE_TEMPLATE/sandbox-feedback.yml`.
- Changed: `electron.vite.config.ts`, `package.json` (scripts, plus a `pathe` or `path-browserify` dependency), `src/renderer/src/env.d.ts`, `src/renderer/src/lib/assetUrl.ts`, `src/renderer/src/components/AppShell.tsx`, `ExportDialog.tsx`, `DiagramPage.tsx`, and the docs.
- Reused unchanged: all of `src/main/services/*` except `VaultWatcher` and `LinkPreviewService`, plus `pdfTree.ts`'s `buildZip`, `ConfirmDialog`, and the print route with its `data-print-ready` signal.

## Verification

1. **Shim contract test** (`src/sandbox/fs.test.ts`, vitest): run the same sequence against Node `fs/promises` in a temp dir and against the shim, and compare results and error codes. Cover mkdir recursive, write, rename over an existing file, readdir withFileTypes, stat, rm recursive and force, cp recursive, and the ENOENT and ENOTEMPTY cases. Use `fake-indexeddb` for persistence: write, rebuild the shim from IDB, read back.
2. **Services on the shim** (`src/sandbox/api.test.ts`): create a note and a child, save, add an image, trash the parent and restore it (cascade), move, duplicate, search, import and save a diagram, reset, seed. Assert the same results as the existing service tests.
3. `npm run lint && npm run typecheck && npm test`. The Electron build still passes and `npm run dev` behaves as before, with no banner.
4. `npm run build:sandbox && npm run preview:sandbox`, then check in Chrome, Firefox and Safari (or WebKit):
   - The seed loads.
   - Edit a note, reload, and the edit is still there.
   - Paste an image and it shows.
   - Diagram arrows stay on their pivots.
   - Search works.
   - Archived: restore and purge.
   - Export: md, md with images (zip), PDF through the print dialog, `.excalidraw`, PNG.
   - Two tabs stay in sync.
   - "Send feedback" opens the pre-filled issue form.
   - Reset brings back the seed.
   - No CSP errors in the console.
   - It works at the 500px minimum width (D31).
5. After the first deploy, open `https://xkarinsan.github.io/central-brain/` in a private window and repeat a short smoke pass. Check that the fonts load from `/central-brain/excalidraw-assets/fonts`, since the `base` path affects them.
