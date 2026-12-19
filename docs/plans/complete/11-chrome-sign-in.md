# Plan 11: sign in to auth-walled sites via Chrome (cookie handoff)

## Context
Notion issue "[19/12/2026] Browser issue": "Sign in with Google" fails in the in-app browser with "This browser or app may not be secure". Google blocks embedded browsers (Electron `<webview>`) on purpose, so every site that uses Google SSO (hellointerview etc.) is unreachable. We already strip `Electron/` and the app name from the UA (`src/main/ipc/browser.ts`, `prepareSession`), and it is not enough: Google also checks Client Hints and other signals.

The fix: the user signs in to the site in real Chrome. A small Chrome extension we ship reads **that site's** cookies and sends them to the app over loopback. The app loads them into the `cb-browser` session and reloads the tab, which is then logged in.

## Decisions confirmed with the user
- Cookie handoff through a Chrome extension. No UA tricks beyond what already exists.
- The session stays in memory (D44 holds). Imported logins end when the app quits; the user hands them off again after a restart.
- Transport: a loopback HTTP server on `127.0.0.1` that runs only during a handoff, plus a one-time pairing code. No native messaging.

## Flow
1. In a browser tab, the user clicks a new toolbar button **Sign in via Chrome** (next to "Open in browser" in `BrowserPane.tsx`).
2. The renderer calls `api.browser.handoffStart(guestId)`. Main:
   - resolves the tab through `guestOf()` and takes the URL from `guest.getURL()`, not from the renderer;
   - starts the server on `127.0.0.1:0` (random port);
   - creates a pairing string `PORT-XXXX-XXXX`: 8 chars of Crockford base32 from `crypto.randomBytes`;
   - opens the page with `shell.openExternal(url)`;
   - returns `{ pairing, host, expiresAt }`.
3. The pane shows a status notice that stays up: "Sign in to *host* in Chrome, then click the Central Brain extension and enter **PORT-XXXX-XXXX**", with Copy and Cancel buttons.
4. In Chrome, the user signs in. Then in the extension popup they paste the pairing string and click **Send login to Central Brain**. The extension:
   - requests the optional host permission for the active tab's origin (`chrome.permissions.request`);
   - reads `chrome.cookies.getAll({ url: tab.url })`, which includes HttpOnly cookies;
   - sends `POST http://127.0.0.1:PORT/handoff` with `{ code, url, cookies }`.
5. Main validates the request, sets the cookies in `session.fromPartition(BROWSER_PARTITION)` and sends `browser:handoffDone { guestId, count, error }` to the host window. It then closes the server.
6. The pane reloads that tab and shows "Signed in with N cookies from Chrome".

## Security rules
- Bind to `127.0.0.1` only. Accept only `POST /handoff`.
- `Host` must equal `127.0.0.1:PORT` (blocks DNS rebinding). `Origin` must start with `chrome-extension://`. `Content-Type` must be `application/json`. Body capped at 256 KB.
- The code is compared in constant time (`crypto.timingSafeEqual`). It works once and expires after 5 minutes. After 5 wrong codes the server closes. One handoff at a time; a new start cancels the old one.
- The handoff `url` host must equal the tab's host. A cookie is kept only if it would be sent to that host: a host-only cookie only for exactly that host, any other for its domain and subdomains, and a bare TLD never. Everything else is dropped (no google.com cookies unless the tab is on Google).
- Cookie values are never logged. Nothing is written to disk.

## Files

**New, main process (pure logic first, so it can be tested):**
- `src/main/browser/handoff.ts`: `createCode`, `formatPairing`, `HandoffSession`, `checkHandoffBody`, `cookieMatchesHost`, `toElectronCookie`.
- `src/main/browser/handoffServer.ts`: a `node:http` server applying the request rules above; takes an `onCookies` callback and an `onEnd` callback.

**Changed:**
- `src/shared/api.ts`: channels `browserHandoffStart`, `browserHandoffCancel`, `browserHandoffDone` (main → renderer); types `BrowserHandoff`, `BrowserHandoffDone`; `Api.browser.handoffStart`, `handoffCancel`, `onHandoffDone`.
- `src/preload/index.ts`: wire the three, with a payload type check on `onHandoffDone` as `onShortcut` does.
- `src/main/ipc/browser.ts`: register the handlers in `registerBrowserIpc`; reuse `guestOf`; set cookies with `ses.cookies.set`, counting successes (a rejected cookie is skipped); close the server on `before-quit`.
- `src/renderer/src/browser/BrowserPane.tsx`: the toolbar button, the pairing notice with Copy and Cancel, and on done: reload plus a success notice. Hidden in the sandbox build.
- `src/sandbox/api.ts`: stubs that throw "not available in the browser".

**New, extension (plain MV3, no build step):** `extension/chrome/`
- `manifest.json`: `permissions: ["cookies", "activeTab"]`, `optional_host_permissions: ["https://*/*", "http://*/*"]`, `host_permissions: ["http://127.0.0.1/*"]`.
- `popup.html`, `popup.js`: pairing field, send button, result or error message.
- `README.md`: load unpacked from `chrome://extensions`, and how to use it.
- Check that `electron-builder.yml` does not package `extension/`.

**Docs:** move this plan to `complete/` as built; add it to `docs/plans/README.md`; new row in `docs/decisions.md`; extend `docs/architecture.md` (Browser IPC row); add a "Sign in via Chrome" process to `docs/key-processes.md`.

## Tests (Vitest, next to the source)
- `src/main/browser/handoff.test.ts`: pairing format and alphabet; code accepted once, reuse rejected, expiry (fake timers), lockout after 5 wrong codes; cookie filtering (same host, parent domain, host-only on a parent, sibling, bare TLD); `toElectronCookie` (host-only, `__Host-`, session vs persistent, sameSite).
- `src/main/browser/handoffServer.test.ts`: a real server on port 0 hit with `fetch`. Rejected: wrong method or path, bad `Host`, missing or web `Origin`, oversized body, bad JSON. A good request calls `onCookies` once and closes the server.

## Verification
1. `npm test`, typecheck and lint.
2. Manual, with `npm run dev`: open hellointerview.com in a browser tab, click Sign in via Chrome, sign in with Google in Chrome, load `extension/chrome` unpacked, paste the pairing string and send; the tab reloads logged in. Also: a wrong code shows an error; Cancel closes the port; restarting the app logs the tab out (D44).
3. Update the Notion issue page with the outcome.

## Found while building
- **Reddit sign-in carried only one cookie.** The extension asked Chrome for `https://www.reddit.com/*`. Chrome only lets an extension read a cookie when it has access to the cookie's own domain, and Reddit's login cookies belong to `.reddit.com`, which `www.reddit.com` does not cover. Only the host-only `subreddit_sort` came through. The extension now asks for the registered domain and its subdomains (`https://*.reddit.com/*`), found with a small guess at the registered domain (`co.uk`-style endings handled, no public suffix list).
- The extension's result now lists how many cookies Chrome had, which the app dropped or refused (names only, never values) and which were loaded, so a failed login can be diagnosed.
- Electron's `session.cookies.set` accepted every well-formed cookie tried (long JWT values, commas, quotes, `SameSite=None`, `__Host-`). It refuses `SameSite=None` without `Secure` and a `__Secure-` name without `Secure`.
