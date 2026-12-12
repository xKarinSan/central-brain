# 10. Website capture (mini browser)

Status: built and run in the real app (a local test site, driven over the debugging port) and the sandbox build compiles; the sandbox pad was not run in a browser by hand. Not committed. See "Found while building" at the end for where it differs from this plan. Source spec: Notion page "[12/12/2026] Note extraction from websites" (Experiments / Learnings / Central Brain), option 2 "Sandbox browser". Must work in the desktop app and in the web sandbox (plan 06). Every API change must also land in `src/sandbox/api.ts` (D41).

## Context

Today, keeping something from a website takes three steps: paste the URL (it becomes a link card), copy and paste the text by hand, then write notes around it. This is slow, the page itself is often forgotten, and remote images do not survive. The renderer's CSP has no `https:` in `img-src`, so a pasted remote image shows "[Image not found]". The spec asks for a small in-app browser: the user drags a rectangle over part of a page, right-clicks, and picks **Copy** (then pastes into any note) or **Write into new page**. The content arrives as real note blocks, with images and videos kept. Nothing about the browsing (history, logins) is saved. Later, the planned AI harness can reuse the same clip pipeline for summaries.

## Decisions confirmed with the user (12/12/2026)

1. "The preview" means the **web sandbox** (GitHub Pages, `npm run preview:sandbox`).
2. In the web sandbox the browser tab is a **paste-in capture pad**. A web page cannot frame most sites or read them (X-Frame-Options, CORS, and the sandbox CSP has `connect-src 'self'`). No third-party proxy is used.
3. A capture is **structured content** (headings, paragraphs, lists, tables, quotes, code, links, images, YouTube embeds). It is not a screenshot. Images are downloaded into the note's `files/`.
4. Videos other than YouTube become a **poster image plus a link**. Downloading video files is later work.

## Scope

In:

- a Browser entry in the sidebar that opens a browser tab (`/browser/<id>`) with back, forward, reload and an address field;
- a Select mode for dragging a rectangle;
- the right-click menu (Copy, Write into new page);
- one clip in `.central-brain/clip/`, overwritten on every capture;
- pasting that clip into a note as blocks;
- the sandbox capture pad.

Out:

- saved history, saved logins, or browser tabs restored after a restart;
- whole-page "reader" scraping (option 1 in the spec);
- screenshot capture;
- downloading video files;
- AI summaries;

## Assumptions (confirmed by the user, 12/12/2026)

The user confirmed all seven; the only change is 4 (tabs stay alive), and the picker in 2 behaves like the browser's inspect-element tool. The browser tab's route holds only a random id, never the address.

1. **Entry point.** A "Browser" row in the sidebar (and an icon in the folded strip) opens a new app tab at a fresh `/browser/<id>`. This is the spec's "New tab". The tab bar's "+" still opens Home.
2. **Select mode works like inspect element.** Clicks and drags go to the website as normal until the **Select** button is on (or Alt is held). Then, as in the browser's element picker: hovering outlines the element under the pointer, a click selects it, a drag draws a rectangle that selects every element inside it, Shift-click adds one, and the arrow keys widen the selection to the parent or narrow it to the first child. The right-click menu acts on the selection. Esc leaves Select mode.
3. **Nothing is kept.**
   - The webview uses an in-memory session partition (`cb-browser`, no `persist:`), so cookies, cache, storage and logins end when the app quits.
   - Browser tabs are not saved in the tab list. Their path holds no URL.
   - Back and forward work only within the session.
4. **Switching tabs does not reload.** Scroll position, form input, the page and its back/forward history are all kept while the tab is open. Plan 09 mounts only the shown page, so the webviews live in a `BrowserHost` rendered by `AppShell` beside the `<Outlet>`: one webview per open browser tab, the inactive ones hidden but still mounted (positioned off-screen with `visibility: hidden`, not `display: none`, so the page keeps its layout and scroll). Closing the tab destroys its webview. The state is lost only when the app quits.
5. **One clip at a time.** **Copy** saves the clip to `.central-brain/clip/` and also puts HTML (with a `data-cb-clip="<id>"` marker) and Markdown (as plain text) on the system clipboard, so the clip can be pasted into other apps. A paste in a note uses the stored clip, with its images, only while the clipboard still holds that clip's marker. Otherwise the normal paste runs.
6. **Source line.** A clip starts with `Source: [<page title>](<url>)` so the page is never forgotten.
7. **Write into new page** creates a top-level note titled with the page title (or untitled naming if the title is empty) and opens it in a **new app tab**, so the browser tab stays where it was.

## Findings that shape the design

- **No webview code exists.**
  - The main window is `sandbox: true` with no `webviewTag` (`src/main/window.ts:7-16`).
  - `src/main/index.ts:55-66` denies popups and blocks navigation of the app window.
  - Everything uses `session.defaultSession`. The only header hook is the YouTube Referer hook in `ipc/video.ts:103-108`.
- **`<webview>` instead of `WebContentsView`.**
  - A `WebContentsView` is a native layer drawn above the page. The selection rectangle, our right-click menu, the search dialog (Ctrl+K) and confirm dialogs would all be hidden under it, and its bounds would have to follow the sidebar resize and the tab bar.
  - A `<webview>` is part of the page layout.
  - Electron discourages `<webview>` but still supports it. All of it sits in `BrowserPage.tsx` and `main/ipc/browser.ts`, so a later switch stays contained.
- **Reading a cross-origin page from main** follows the `video:frame` pattern (`ipc/video.ts:34-97`). Main runs a fixed script and passes it only validated JSON, then validates the result again. Here the script runs on the guest's `webContents` in an **isolated world**, so page scripts cannot tamper with it.
- **Every image has to be downloaded and stored** because of the CSP. Main downloads through the `cb-browser` partition's own session (`session.fetch`), so images behind the site's login or signed URLs work. `note.addImage` already enforces the types (png, jpg, gif, webp, svg) and the 25 MB cap (`NoteService.ts:83-93`, `shared/api.ts:274-277`).
- **Converting HTML to note content.**
  - Pasted HTML goes through ProseMirror's parse rules only. A YouTube `<iframe>` is dropped, because no node has an iframe rule.
  - `parseYouTube` (`src/shared/youtube.ts:22-40`) already accepts `/embed/` URLs.
  - No HTML-to-Markdown tool exists. A headless `new Editor({ extensions: baseExtensions(), content: html })` followed by `storage.markdown.getMarkdown()` (pattern in `editor/roundTrip.test.ts:10-11`) gives the same result as a paste and keeps one schema. It needs a DOM, so it runs in the renderer.
- **`.central-brain/` is neither scanned nor watched** (`VaultService.ts:328-332`, `VaultWatcher.ts:28-34`). A clip folder there stays out of the tree, search and rescans. The sandbox gets the same behaviour through its fs shim.
- **Creating a note.** `vault.create` returns only an id. Content is then written with `note.save(id, markdown, title)`. Images need the note id first.
- **Tab persistence.** Tabs persist any path except print paths (`tabsStore.ts:160-198`), so `browser` paths have to be filtered out the same way.

## Flow

```mermaid
flowchart LR
  subgraph Desktop
    W["&lt;webview&gt; partition cb-browser"] -->|"Select + right-click"| C["browser:capture(guestId, rect)"]
    C -->|"fixed script, isolated world"| X["html + image urls"]
    X -->|"session.fetch, checks"| CS1["ClipService.begin + addImage"]
  end
  subgraph Sandbox
    P["Capture pad: paste text/html + image files"] --> CS2["clip.begin + clip.addImage"]
  end
  CS1 --> M["clipToMarkdown (renderer, headless TipTap)"]
  CS2 --> M
  M --> S["clip.save → .central-brain/clip/clip.json"]
  S -->|"Copy"| CB["system clipboard + marker"] -->|"Ctrl+V in a note"| PI["clip.pasteInto(noteId) → insertContent"]
  S -->|"Write into new page"| NN["clip.createNote() → open in new tab"]
```

## Phase 0: Spikes (each one is a go or no-go)

1. **`<webview>` in this app.** Check it in `npm run dev` and `npm start`, with `webviewTag: true`, the `cb-browser` partition and the `will-attach-webview` hardening. Check that the app's own overlays draw over it. Load Wikipedia, MDN, Medium, a news site and a site with a login. Check what a normal Chrome user agent (with "Electron" and the app name stripped) does for sites that refuse embedded browsers.
2. **Extraction script** in an isolated world. Check lazy images (`data-src`, `srcset`, `<picture>`), open shadow roots, cross-origin iframes inside the page (YouTube kept, others become links), and the guest zoom factor against the rect.
3. **`session.fetch` of images** with the partition's cookies. Check CDNs that need a Referer (set it to the page URL), and AVIF (keep it as a link unless it can be converted).
4. **tiptap-markdown `insertContent(markdown)`** under TipTap 3. It has to parse at the cursor (images, tables, a video URL paragraph) as one transaction.
5. **Sandbox paste.** Check what `text/html` holds when copying from Chrome, Firefox and Safari, and how image `src`s appear (remote URLs or `data:`).

The output of phase 0 is a "Findings" section in this file, and the decisions it forces are added to `decisions.md`.

## Phase 1: Clip store (both builds)

Files: `src/main/services/ClipService.ts` (new) and `ClipService.test.ts`, `src/shared/api.ts` (`clip.*` channels, `Clip` type), `src/main/ipc/clip.ts` (new, registered in `main/index.ts`), `src/preload/index.ts`, `src/sandbox/api.ts`.

- **Folder.** `.central-brain/clip/` holds `clip.json` (`{ id, title, sourceUrl, capturedAt, markdown }`) and `files/`.
- **API.**
  - `begin()`: deletes the folder and starts a new clip id (spec step 6: the contents are overwritten).
  - `addImage(bytes, name)`: same checks as `NoteService.addImage`. Move that check into a shared helper. Returns `files/<uuid>.<ext>`.
  - `save({ markdown, title, sourceUrl })`: caps the sizes (Markdown up to 5 MB, title up to 500 characters) and uses `atomicWrite`.
  - `read()`: returns the clip, or null.
  - `pasteInto(noteId)`: copies the clip images that the Markdown uses into the note through `NoteService.addImage`, rewrites only those paths, and returns the Markdown. Reuse the image-path rewriting from `exportMarkdown.ts` where it fits.
  - `createNote(parentId?)`: create, then `pasteInto`, then `NoteService.save` with the title, all under `vault.runExclusive`. Returns the id.
- **Sandbox.** The same service runs on the fs shim, wired up in `sandbox/api.ts`.
- **Tests.**
  - `begin` wipes old files.
  - Image type and size limits.
  - `pasteInto` leaves remote and other links alone.
  - `createNote` writes the title, the body and the images.
  - A missing or damaged `clip.json` gives null.

## Phase 2: HTML to note content (renderer, both builds)

Files: `src/renderer/src/clip/clipHtml.ts` (new, a pure DOM pre-pass), `clipHtml.test.ts` (happy-dom), `clip/clipToMarkdown.ts` (new).

- **Parsing.** Parse with `DOMParser`, which is inert: no scripts run and nothing reaches the live DOM.
- **Pre-pass.**
  - Drop `script`, `style`, `noscript`, form controls and hidden elements.
  - Unwrap layout wrappers.
  - A YouTube iframe becomes `<p>https://youtu.be/<id>?t=..</p>`, which `VideoNode` picks up.
  - A `<video>` becomes its poster image (if it has one) plus `<p><a href=src>Video: <title></a></p>` (http(s) sources only; `blob:` and streams get a link to the page).
  - Any other iframe becomes a link.
  - Images:
    - a `cbclip:<key>` image becomes `files/<name>`;
    - a failed download becomes `<p><a href=url>Image: alt</a></p>`.
  - Only `http(s)` and `mailto` links are kept; any other link is unwrapped to its text.
  - Prepend the source line (assumption 6).
- **Convert.** Use a headless `Editor` with `baseExtensions()`, take the Markdown, then destroy the editor.
- **Tests.**
  - Headings, lists, a table, code and a quote.
  - A YouTube iframe becomes a video block URL.
  - A video becomes a poster plus a link.
  - A `javascript:` link is dropped.
  - A missing image becomes a link.
  - The source line is present.
  - Oversized input is capped.

## Phase 3: Browser tab (desktop)

Files:

- `src/renderer/src/App.tsx` (lazy `browser/:id` route);
- `pages/BrowserPage.tsx` (new);
- `browser/BrowserToolbar.tsx` (new);
- `store/browserStore.ts` (new; in memory only, holds the url, title and history flags per tab id);
- `store/tabsStore.ts` (a `browser` target and its title; `saveTabs` drops it);
- `components/TabBar.tsx` (icon);
- `components/Sidebar.tsx` (Browser row and folded-strip button);
- `components/Icons.tsx`;
- `lib/sandbox.ts` (`pageKind`);
- `src/main/window.ts` (`webviewTag: true`);
- `src/main/index.ts` (`web-contents-created` hardening).

- **Toolbar.**
  - Back, forward, reload or stop.
  - The address field adds `https://` when it is missing and refuses anything that is not http(s).
  - Open in the system browser.
  - **Select**.
  - An empty tab focuses the address field and shows a one-line hint.
- **Keep-alive host.** `browser/BrowserHost.tsx` (new, mounted in `AppShell`) renders one `<webview>` per browser tab id in `browserStore`. The `/browser/:id` route renders `BrowserPage`, which is only the toolbar and a slot the active webview is sized into (a `ResizeObserver` gives the host the slot's rectangle). A tab closed in `tabsStore` removes its store entry and so its webview. Memory grows with open browser tabs, so the tab bar warns (a note in the toolbar) past 8 open browser tabs.
- **Tab title.** It is the page title (`page-title-updated`), read from `browserStore`.
- **Hardening in main.**
  - `will-attach-webview` deletes any preload and forces `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true` and `partition: 'cb-browser'`. It refuses a non-http(s) `src`.
  - It records the guest's webContents id against its embedder window, for phase 4.
- **On the `cb-browser` partition and its guests.**
  - Popups load in the same guest; no new windows.
  - `will-download` is cancelled, and a message offers to open the address in the system browser.
  - Every permission request is denied (camera, microphone, location, notifications and the rest).
  - The user agent has "Electron" and the app name stripped.
  - The app window's own guards are unchanged.
- **Shortcuts.** When the page has focus, the guest swallows the keys. Its `before-input-event` forwards the app's tab shortcuts (`isTabShortcut` in `tabsStore.ts`) and Ctrl+K to the renderer.

## Phase 4: Region select and capture (desktop)

Files: `browser/RegionSelect.tsx` (new), `browser/CaptureMenu.tsx` (new), `src/main/ipc/browser.ts` (new: `browser:capture`), `src/main/browser/extractScript.ts` (new: the fixed script plus a pure `pickBlocks(boxes, rect)`), `src/main/browser/downloadImages.ts` (new), and tests for both.

- **Picker overlay (inspect-element style).** In Select mode, a transparent layer over the webview takes the pointer. The page cannot be asked about its elements from the renderer, so:
  - **Hover:** the layer sends the point to `browser:probe(guestId, point)` (throttled to about 30 per second, newest answer wins). Main runs a fixed script in the isolated world that does `elementsFromPoint` through open shadow roots, skips zero-size and hidden elements, picks the smallest content element, and returns `{ box, tag, path }`. The layer outlines `box` and shows the tag name in a small label.
  - **Click:** selects that element. **Shift-click** adds one. **Up and Down arrows** widen to the parent or narrow to the first child (`browser:probe` takes a `relation` for this), like walking the DOM tree in inspect element.
  - **Drag:** after a 4 px move (as in `BlockMarquee.tsx`, D43) a rectangle is drawn and everything it covers is selected (`pickBlocks`, below).
  - The selection is a list of element handles held in the isolated world (a `WeakRef` list on a per-guest object), so the renderer holds only numbers and boxes, never page objects. Scrolling or resizing the page re-asks for the boxes.
  - Esc clears the selection, and a second Esc leaves Select mode.
- **Menu.** A right-click on the selection (or inside the rectangle) opens our own menu: **Copy** and **Write into new page**. While a capture runs, the menu is busy. Errors show inline in the toolbar.
- **`browser:capture(guestId, rect)`.**
  1. Check that the guest belongs to the sender's window.
  2. Check the rect with `checkRect` from `ipc/video.ts`, against the guest's size. Allow for the zoom factor.
  3. Run the script in an isolated world, with only the selection (element handle numbers, or the rect) passed as JSON.
- **Script.**
  - For a click selection, use the chosen elements as they are. For a rectangle, walk the DOM, including open shadow roots, and take the visible elements whose box lies at least 60% inside the rect. Keep only the highest such elements, in document order. A text block crossing the edge is kept whole if more than half of it is inside.
  - Drop elements nested inside another selected element, then clone those elements and make every `href` and `src` absolute.
  - Pick each image from `currentSrc`, the best `srcset` entry, `data-src` or `<picture>`, and replace its `src` with `cbclip:N`.
  - Return `{ title, url, html, images: [{ key, url, alt }] }`, capped at 2 MB of HTML and 200 images.
- **Main.**
  1. Validate the result again.
  2. Download the images through `session.fromPartition('cb-browser').fetch`, with the Referer set to the page, 15 s per image, the 25 MB cap, the type sniffed from magic bytes, 4 at a time. Decode `data:` images.
  3. Call `ClipService.begin()`, then `addImage` for each image.
  4. Return `{ title, url, html, images: { key: path | null } }`.
- **Renderer.**
  1. Run `clipToMarkdown`, then `clip.save`.
  2. **Copy** writes the clipboard (assumption 5) and shows a short "Copied" message.
  3. **Write into new page** calls `clip.createNote()`, refreshes the tree, then `openInNewTab('/note/<id>')`.
- **Tests.** `pickBlocks` box rules, result validation, type sniffing, and the guest ownership check.

## Phase 5: Paste a clip into a note (both builds)

Files: `src/renderer/src/editor/PasteClip.ts` (new extension), `extensions.ts` (ordered before `PasteLinkCard` and the image paste), and a test.

- **`handlePaste`.** It applies when the clipboard HTML holds `data-cb-clip="<id>"` and `clip.read()` returns that id. It then calls `clip.pasteInto(noteId)` and `insertContent(markdown)` at the selection, in one transaction, so one undo removes it. The note id comes the same way `imageUpload.ts` gets it.
- **Otherwise.** With no match, a read-only editor, or a missing clip, the normal paste runs.
- **Tests.** A matching marker inserts an image, a table and a video block. A stale marker falls through.

## Phase 6: Web sandbox capture pad

Files: `pages/BrowserPage.tsx` (sandbox branch), `browser/CapturePad.tsx` (new), `src/sandbox/api.ts` (`browser.capture` throws "not available in the browser"), `docs/decisions.md` (D41 list).

- **Same entry points.** The route, sidebar row and tab are the same as on the desktop. The address field plus **Open site** opens the address in a real browser tab (`window.open`, `noopener`).
- **The pad.** Under it is a paste target: "Select part of the page there, copy it, and paste it here". Pasted HTML is converted (phase 2) and shown in a read-only TipTap preview; it is never rendered raw. Plain text becomes paragraphs.
- **Actions.** **Copy** and **Write into new page** are buttons, and the same items appear in a right-click menu on the preview. They are the same functions as on the desktop.
- **Images.**
  - Image files on the clipboard and `data:` images are stored with `clip.addImage`.
  - Remote images cannot be fetched (CORS, `connect-src 'self'`), so they stay as `Image: alt` links.
- **Source URL.** It is taken from the address field, if filled.

## Phase 7: Docs

- `docs/decisions.md`:
  - **D44**: the browser tab (webview, `cb-browser` in-memory partition, nothing kept, hardening);
  - **D45**: the clip folder, one clip, the marker paste, a new page in a new tab, the source line;
  - **D46**: capture rules (structured content, images downloaded, YouTube becomes a video block, other video becomes a poster plus a link);
  - **D41**: amend it with the sandbox pad.
- `docs/architecture.md`: Browser IPC and `ClipService` rows, `.central-brain/clip/` under "Data on disk", and the `/browser/:id` route.
- `docs/key-processes.md`: a "Capture from a website" flow.
- `README.md`: add the pad to the list of sandbox differences.
- `docs/plans/README.md`: mark plan 10 as built when it is.

## Risks

- Keeping hidden webviews alive costs memory and CPU (pages keep running scripts). Mitigation: the 8-tab warning, and a hidden guest is set to `setAudioMuted(true)` and `setBackgroundThrottling` stays on.

- `<webview>` may be removed in a future Electron. Mitigation: it is contained in two files, and `WebContentsView` with a native menu is the fallback.
- Some sign-ins (for example Google) refuse embedded browsers. Mitigation: the user agent, and "Open in system browser".
- Messy pages (ads, lazy layouts) give imperfect captures. The rectangle limits what is taken, as the spec expects.
- Page HTML is untrusted. Mitigations:
  - it is parsed only by `DOMParser` and the ProseMirror schema;
  - links are filtered;
  - the guest has no preload, its own partition and all permissions denied;
  - main validates every result again and caps its size.
- Captures are for a person's own notes: one region per user action, with no crawling.

## Verification

- `npm run typecheck`, `npm run lint`, `npm test`, including the new tests: `ClipService`, `clipHtml`, `pickBlocks`, image download validation and `PasteClip`.
- **Desktop** (`npm run dev` and `npm start`):
  1. Open Browser from the sidebar and load a Wikipedia article.
  2. Select a heading, a paragraph, a list and an image.
  3. Choose Copy, then press Ctrl+V in a note. Expect blocks plus the image stored in `files/`.
  4. Choose Write into new page. Expect a new tab with the titled note, the source line and the images.
  5. Capture a page with a YouTube embed. Expect a video block.
  6. Capture a page with `<video>`. Expect a poster plus a link.
  7. Try Medium and a site with a login.
  8. Check that `.central-brain/clip/` is replaced on each capture.
  9. Check that Ctrl+K and Ctrl+Tab work while the page has focus, and that the search dialog draws over the page.
  10. Restart. Expect no browser tabs and no cookies.
  11. Scroll a page and type into a form field, switch to a note and back. Expect the scroll position and the typed text to be unchanged, and no reload.
  12. In Select mode, hover shows an outline with the tag name, a click selects one element, Shift-click adds, the arrow keys widen and narrow, and a drag selects everything inside.
- **Sandbox** (`npm run build:sandbox`, then `npm run preview:sandbox`, in Chrome and Firefox):
  1. The Browser row opens the pad.
  2. Copy from Wikipedia in another browser tab and paste it in.
  3. Try Write into new page, and paste into an existing note.
  4. Remote images become links. A pasted screenshot is stored.

## Critical files

`src/main/window.ts`, `src/main/index.ts`, `src/main/ipc/video.ts` (pattern and `checkRect`), `src/main/services/NoteService.ts`, `src/main/services/atomicWrite.ts`, `src/main/services/exportMarkdown.ts`, `src/shared/api.ts`, `src/preload/index.ts`, `src/sandbox/api.ts`, `src/renderer/src/App.tsx`, `components/AppShell.tsx` (hosts `BrowserHost`), `store/tabsStore.ts`, `hooks/useTabs.ts`, `components/Sidebar.tsx`, `components/TabBar.tsx`, `editor/extensions.ts`, `editor/PasteLinkCard.ts`, `editor/imageUpload.ts`, `editor/VideoNode.ts`, `src/shared/youtube.ts`, `editor/BlockMarquee.tsx`, `src/renderer/index.html`, `src/sandbox/index.html`.

## Found while building

- **Phase 0, spikes.** (1) `<webview>` loads with the existing CSP (`about:blank` and an http address both worked), and the app's overlays draw over it. (4) `insertContent(markdown)` under TipTap 3 and tiptap-markdown parses at the cursor (heading, image, table, video address), covered by `PasteClip.test.ts`. The Medium, login and Chrome-user-agent checks, and AVIF, were **not** tried; spike 5 (what each browser puts on the clipboard) was not tried either.
- **Keep-alive.** Built as planned (`BrowserHost` in `AppShell`). Checked: scroll position and typed input survive switching to Home and back, and closing the tab removes the webview.
- **Picker.** The hover outline, click, arrow keys (parent / child), rectangle drag, right-click menu and wheel scroll work. **Alt+drag was not built**: the page swallows the key, so only the Select button turns the picker on.
- **Capture.** Copy and Write into new page were run: a heading, paragraph with links made absolute, image stored in `files/`, list, YouTube embed as a video block address, video as poster plus link. Pasting a marked clip into a note inserted the blocks, with the image and a working video block.
- **Shortcuts.** Ctrl+T pressed while the page has the focus reaches the app (main forwards it, `AppShell` replays it).
- **The sandbox pad shows the pasted clip as Markdown text**, not a read-only editor, to keep it small.
- **The 8-tab warning was not built.**
- **Not done:** automated tests for `BrowserPane` and `PickLayer` (the UI was checked by hand over the debugging port), the sandbox pad's paste handling in Chrome, Firefox and Safari, and Windows-only behaviour was the only platform tried.
