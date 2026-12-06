# 08. Video block

Status: built and run in the real app (dev and a built `file://` run), except what is listed under "Found while building". Not committed. Source spec: Notion page "Video block" (Experiments / Learnings / Central Brain), inspired by VNotes (`xKarinSan/video-notes`). Every API change must also land in `src/sandbox/api.ts` (D41).

## Scope

In: a YouTube video block (player, Snapshot button, Note panel); a pasted or loaded YouTube link becomes one; a snapshot is saved as a timestamp link plus an image block; a note is saved as a timestamp link plus text; the same blocks render in the read-only views (PDF export, sandbox print, Markdown export).
Out: video "upload" and video "ingestion" (listed under "Features to be added" on the page, but "To be done" covers only the block, so they are later work); non-YouTube video hosts; downloading videos (yt-dlp); captions or transcripts; playlists.

## Assumptions to confirm before building

1. **"Preview" means the read-only render**: the `/print/<id>` page behind PDF export, the sandbox's print dialog, and Markdown export. It is not a new feature. If you meant the link preview card, the plan covers that too (a YouTube link no longer makes a card, see 3).
2. **Snapshots go to the note's `files/` folder as PNG**, through the same `note.addImage` path as pasted images (D20), so duplicate, move, trash, export and search need no new rules. This is what "treated like images" is taken to mean.
3. **A YouTube link always becomes a video block**, as the page says. The Markdown stays a bare URL paragraph, so a YouTube link can no longer be shown as a link card. Existing notes holding a bare YouTube URL turn into video blocks when opened. Saved text is identical, so nothing on disk changes.
4. **Where captures land**: right after the video block, in capture order (each new snapshot or note goes below the previous one from the same video, until the user moves on). Not at the cursor.
5. **A note is one paragraph**: `[12:34](https://youtu.be/ID?t=754) the note text`. Lines typed in the text area become separate paragraphs below it.
6. **"Write" inserts the note and clears the text area.** "Clear" empties the text area without inserting. The Note panel stays open between notes and its open state is not saved.

## Findings that shape the design

- **A cross-origin iframe cannot be drawn to a canvas**, so the snapshot cannot be taken in page code the way an image is. Desktop: the main process captures the pixels of the window region over the iframe (`webContents.capturePage(rect)`), which includes cross-origin content. Browser (sandbox): screen-capture the current tab (`getDisplayMedia` with `preferCurrentTab`) and crop to the iframe (Region Capture, `CropTarget.fromElement`). That is Chromium only: elsewhere the button is disabled with an explanation.
- **Reading the current time from the iframe** needs YouTube's player messages. The documented route is loading `https://www.youtube.com/iframe_api`, which needs `script-src` widened. Instead we speak the player's `postMessage` protocol directly (`{event:'listening'}` in, `infoDelivery` with `currentTime` out, `command` messages for seek, play and pause), which keeps `script-src 'self'`. It is the same protocol the official API uses but is not documented, so the spike below checks it first.
- **The CSP has no `frame-src`**, so iframes fall back to `default-src 'self'` and are blocked. Both `src/renderer/index.html` and `src/sandbox/index.html` need `frame-src https://www.youtube-nocookie.com`.
- **Production loads the renderer from `file://`.** YouTube embeds refuse to play with no valid referrer or origin ("Error 153, video player configuration error"). The sandbox is served over https and is fine. The dev server is `http://localhost`. Phase 0 checks the packaged path first.
- **Overlays**: a paused YouTube player draws its control bar, title and suggestions on top of the video, and a capture of the window would include them. Phase 0 measures this.

## Phase 0: Spikes (do first, each is a go or no-go for the design)

1. Embed a YouTube iframe in the real Electron app (built path, `file://`) and the dev path. If error 153 appears, fix with one of: a `Referer` header set for `youtube-nocookie.com` requests by `session.webRequest.onBeforeSendHeaders`, or serving the renderer from a standard custom scheme. Record which.
2. Receive `currentTime` and send `seekTo` through `postMessage`, with no script added to the CSP.
3. `capturePage` of the iframe's rect while playing and while paused: check scale (devicePixelRatio), a partly scrolled-off iframe, and what the overlay does. If the overlay is unacceptable, fall back to `controls=0` with our own play, pause and seek bar over `postMessage` (more work, listed under Risks).
4. Chromium Region Capture in the sandbox: prompt behaviour, indicator, cost of a per-click stream versus a kept stream.

Output of phase 0: a short "Findings" note in this file, and the decisions it forces added to `decisions.md`.

## Phase 1: The video block (schema, Markdown, paste, load)

Files: `editor/VideoNode.ts` (new, schema and Markdown only, like `ImageNode.ts`), `editor/videoUrl.ts` (new, pure), `editor/videoUrl.test.ts`, `editor/PasteLinkCard.ts`, `editor/extensions.ts`, `editor/slashItems.ts`, `editor/roundTrip.test.ts`.

- `videoUrl.ts`: `parseYouTube(url)` returns `{ id, start }` or null. Handles `youtube.com/watch?v=`, `youtu.be/`, `/shorts/`, `/embed/`, `/live/`, `m.` and `www.`, `youtube-nocookie.com`; start from `t=` (`754`, `754s`, `12m34s`) or `start=`; ignores `list=`. Also `formatTimestamp(sec)` (`3:05`, `1:02:03`) and `timestampUrl(id, sec)` giving `https://youtu.be/<id>?t=<sec>`. The id must match `[\w-]{11}`.
- `VideoNode`: block, atom, selectable, draggable, attribute `url`. Markdown is the URL on its own line (same as `LinkPreviewNode`). `parseHTML` at priority 195, above the card's 190, accepts a paragraph holding only a YouTube address (same one-child rules as the card: not in a list item or table cell). The url attribute keeps the text as written, so a round trip never rewrites it.
- Paste: `pasteUrlAsCard` makes a video node for a YouTube address and a card for any other web address.
- Slash menu: "Video" inserts an empty video block showing a URL field (Enter accepts a YouTube address, anything else is refused with a message).
- Block menu (D28): Turn into does not apply (like cards and images); Duplicate and Delete do.
- Tests: `parseYouTube` table (all URL shapes, bad ids, `t=` forms), Markdown round trip of a video block, a card still made for a non-YouTube URL, video not made inside a list item or table cell.

## Phase 2: The player and the Note panel

Files: `editor/VideoBlock.tsx` (new), `editor/videoPlayer.ts` (new, the `postMessage` client), `editor/videoPlayer.test.ts`, `assets.css`, both `index.html` files (CSP).

- Layout: 16:9 iframe (`youtube-nocookie.com/embed/<id>?enablejsapi=1&start=<n>&rel=0&playsinline=1`), below it a row: **Snapshot**, **Note** (toggles the panel), and the open-on-YouTube link. The Note panel: a text area, **Clear**, **Write**.
- `videoPlayer.ts`: `createPlayer(iframe)` returns `{ getTime(), seekTo(sec), onState }`; it sends `listening`, keeps the latest `currentTime`, ignores messages whose `event.source` is not our iframe. If no time has arrived (offline, blocked, player not ready), Snapshot and Write ask for it by showing a small "Enter time" field in place of failing silently.
- The iframe is not drawn while the page is read-only (phase 5).
- Offline or an embed the owner has blocked: the block shows the poster card (phase 5) and an "Open in browser" link instead of a broken frame.
- The Note panel's open state, and its text, live in the view only and are not saved in the file.

## Phase 3: Notes (timestamp capturer)

Files: `editor/videoCapture.ts` (new, pure: builds the blocks to insert), `editor/videoCapture.test.ts`, `VideoBlock.tsx`.

- "Write" builds `[<mm:ss>](<timestampUrl>) <text>` as a paragraph with a link mark, then one paragraph per extra line, and inserts them after the video block's capture position (assumption 4). The text area is cleared and keeps focus. Empty text (after trimming) does nothing.
- Capture position: the view keeps the position after its last insert and maps it through every transaction; if it no longer sits right after a capture, it falls back to directly after the video block.
- One transaction per capture, so one undo removes it.
- Tests: the built content for one line and for several, the escaped link text, the position mapping after edits above and below.

## Phase 4: Snapshots

Files: `main/ipc/video.ts` (new), `shared/api.ts` (`video.capture`), `main/index.ts`, `preload/index.ts` and `index.d.ts`, `sandbox/api.ts`, `editor/videoSnapshot.ts` (new), `VideoBlock.tsx`.

- Desktop: the renderer sends the iframe's `getBoundingClientRect()` (rounded, clamped to the window). `video:capture` checks the rect is inside the main window's content bounds and no larger than 4000 px a side, calls `capturePage(rect)` and returns PNG bytes. No paths and no free-form arguments reach the main process.
- Browser: `videoSnapshot.ts` uses `getDisplayMedia({ preferCurrentTab: true })`, crops with `CropTarget.fromElement(iframe)`, grabs one frame and stops the tracks (or keeps the stream, per phase 0). Not Chromium: the button is disabled with "Snapshots need Chrome or Edge in the web version".
- Both paths end the same way: bytes go to `note.addImage(noteId, bytes, 'snapshot-<mm-ss>.png')`, then one transaction inserts the timestamp paragraph and an image node (`alt` "Video snapshot 12:34") after the capture position.
- The snapshot is taken first, then the time is read, then inserted. The time read first would drift while the video plays, so it is read in the same tick as the capture call.
- Errors (no time, capture refused, image too large) show an inline message in the block, not `window.alert`.
- Sandbox: `video.capture` is not offered by the shim API; `window.api.video.canCapture` tells the block which path to use.

## Phase 5: Preview and export (read-only views)

Files: `VideoBlock.tsx` (read-only branch), `pages/PrintPage.tsx` (readiness), `main/services/exportMarkdown.ts` (check only), `assets.css`.

- When the editor is not editable (`PrintPage`, the sandbox print frame) the block draws no iframe: a poster card with the video's title, the thumbnail and a play badge, and the URL as a link. The poster comes from `link:preview` (Open Graph title and image, returned as a data URI and cached, D21), so there is no new network code and the CSP stays as it is. The card carries `data-loading` until the preview has answered, so the print readiness poll waits for it (the same signal the link cards use).
- Failed preview (offline, no cache): the card shows the URL alone and the print still finishes.
- Snapshots are image nodes, so they print and export as images with no change.
- Markdown export: the bare URL and the timestamp links are plain Markdown. Check that child-page text and image rewriting do not touch the `t=` links, and add a case to `exportMarkdown.test.ts`.
- PDF with child pages and project exports need nothing new.
- Sandbox: `link:preview` is not available in the sandbox (D41), so the card shows the thumbnail through `https://i.ytimg.com/vi/<id>/hqdefault.jpg` only if the CSP allows it. Decision for the sandbox: show the URL card without a thumbnail. Do not widen `img-src`.

## Phase 6: Timestamp links seek the video (small, recommended)

Files: `editor/VideoSeek.ts` (new extension), `LinkPopover.tsx` (check only).

- A click on a link whose address is a YouTube URL with a `t=` and whose video id matches a video block in the same note seeks that block's player and scrolls it into view, instead of opening the browser. Any other link behaves as today. A modifier-click (Ctrl or Cmd) opens it in the browser.
- Tests: link matching by id and time parsing; no match falls through.

## Phase 7: Demo vault and docs

- `src/sandbox/seed`: add a "Video notes" demo note with a video block, a timestamp note and a snapshot image (a small PNG). `seed.test.ts` keeps passing.
- `docs/decisions.md`: D42 (video block storage, CSP `frame-src`, the `postMessage` client, capture paths, the YouTube-link-always-a-video rule) plus whatever phase 0 forces. `docs/architecture.md`: the new IPC and the block.
- `docs/plans/README.md`: add this plan to the reading order.

## Risks

- YouTube's embed rules and the undocumented `postMessage` protocol can change. Mitigation: all of it sits in `videoPlayer.ts`, with a manual time field as the fallback.
- Capturing a window region records whatever is on screen over the iframe (a tooltip, a dialog). The snapshot hides the app's own popovers first and uses the player area only.
- The `controls=0` fallback (phase 0, point 3) adds a play, pause and seek bar of our own, roughly a phase of extra work.
- Capturing a video frame is for a person's own notes on a video they are watching. The plan does not download video files.

## Verification

- `npm run typecheck`, `npm test`, and the new test files above.
- In the real app (dev and a built run): paste a YouTube link; the block plays; Snapshot adds a timestamp line and an image whose picture matches the frame; Note then Write adds a timestamped note; reload, and the file holds only a URL, timestamp links and `files/` images; undo removes one capture; Export Markdown and Export PDF show the poster card, notes and snapshots; the PDF waits for the poster.
- In the sandbox build in Chrome: the same, plus Firefox showing the disabled Snapshot button with its message.
- Offline: the block shows the card and "Open in browser", and the page still opens.

## Critical files

`src/renderer/src/editor/PasteLinkCard.ts`, `LinkPreviewNode.ts` (pattern to copy), `ImageNode.ts`, `imageUpload.ts`, `extensions.ts`, `src/renderer/src/pages/PrintPage.tsx`, `src/main/window.ts`, `src/main/index.ts`, `src/main/services/LinkPreviewService.ts`, `src/renderer/index.html`, `src/sandbox/index.html`, `src/sandbox/api.ts`.

## Found while building

- **Phase 0, spikes.** (1) A built `file://` run plays the embed; the Referer header is in as a precaution and was not tried without it. (2) `postMessage` works with no CSP change: the time arrives and `seekTo` is sent. (3) `capturePage` of the iframe gives a clean frame while playing; a paused video carries YouTube's title, play button, control bar, "More videos" and captions, and `controls=0` does not remove them. Amendment: the overlay fades about 4.5 s after play, which made a window capture of a paused video a 5 s replay (`cleanFrame.ts`). That is now only the fallback (web version): on the desktop the app reads the `<video>` pixels from inside the player's page (`video:frame`), which is the plain frame in about 50 ms. (4) Region Capture was not used: the sandbox captures the tab and crops by the video's position in the frame; it is **not tested**.
- **Link preview could not do YouTube**: the page's meta tags sit past the 512 KB read limit. Fixed with an oEmbed path in `LinkPreviewService` (test added). In the sandbox there is no preview (D41), so the poster shows the address only.
- **The sticky top bar can sit over a video**, and a capture would include it. The video is now centred before a capture and the capture is refused if any corner is covered.
- **Amendment: a snapshot image is a normal image.** Clicking it no longer moves the video; only the timestamp link above it does (`snapshotSource` is removed). **Phase 6 is built** (`VideoSeek.ts`): a plain click on a timestamp link whose video is on the page moves that video to the time and scrolls it into view; Ctrl, Cmd or Shift with the click, a link to a video not on the page, and any other link behave as before, and the hover popover still offers Open, Edit and Remove. Checked in the running app.
- **Not done:** the pending-time form and the sandbox capture path have no automated test; the block menu's Duplicate and Delete on a video block were not tried by hand.
- Sandbox demo: a video block and a timestamp note in the Welcome note. No snapshot image in the seed.
