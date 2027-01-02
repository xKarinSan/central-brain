# Plan 15: releases from a version tag, and Windows auto-update

**Status: built (D54).** Built and checked locally; no tag has been pushed, so the release workflow and a real update have not run yet.

## Goal

- A release happens on a tag `v<a.b.c>`, not on a push to `main`. A push to `main` only runs the tests.
- Each installed copy updates itself. Windows only.

## Releasing

```bash
git tag v1.0.1
git push origin v1.0.1
```

The tag is the version: the workflow writes it into `package.json` for that build, so nothing needs a version bump in a commit. `.github/workflows/release.yml` then runs the typecheck and tests (`test.yml`, which also runs on every push to `main`), publishes the Windows installer as a GitHub Release, and deploys the web sandbox. The release stays a draft until every file is uploaded. For its notes, commit `docs/releases/<tag>.md` before tagging; without that file GitHub writes them.

One-time setup, on GitHub: Settings -> Environments -> `github-pages` -> add a **tag** rule `v*`. It allows only `main`, so the sandbox deploy would be refused.

## Updating

`src/main/updater.ts` uses `electron-updater` with the GitHub Releases of this repo. It runs only in the installed Windows app, at startup and every 4 hours. A newer version downloads in the background; the sidebar then shows **Restart to update**. If that is ignored, the update installs when the app is next closed. A failed check is logged and never shown.

## Saving before quit

A restart must not lose typing, and closing the window had the same gap:

- The app quit while the last save was still being written. Quitting now waits for saves in progress (`src/main/pendingWrites.ts`), and the vault closes on `will-quit`, not `before-quit`.
- A diagram drew its thumbnail before sending the save, so a closing window never sent it. On close it now saves without a new thumbnail.

## Check after the first release

Install `v1.0.1` from the release page, push `v1.0.2`, and confirm that the button appears, the restart lands on 1.0.2, the notes are all there, and the sandbox shows the new version. Confirm too that a push to `main` runs the tests and deploys nothing.

## Not included

- macOS and Linux releases.
- Code signing. Windows SmartScreen may warn when the installer is run by hand.
