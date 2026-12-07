# 09. Tabs

Status: built, not committed. Tests, typecheck and build pass; the by-hand checks under Verification (step 3 onward) are not done yet. Source: user request (7/12/2026): "allow multiple tabs like Notion", so more than one item can be open at once. Every API change must also land in `src/sandbox/api.ts` (D41), though this plan needs no new API.

## Scope

In: a tab strip above the page; any item that opens today can sit in a tab (notes, diagrams, projects, plus Home and Archived); open in a new tab with Ctrl/Cmd+click, middle-click, "Open in new tab" in a row's "..." menu, or Ctrl/Cmd+Enter in search; close, reorder and switch tabs by mouse and keyboard; tabs and the active tab survive a restart; a scroll position for each tab.
Out: a side-by-side split of two tabs (decided: tabs only, one shows at a time); keeping cursor and selection per tab; keeping hidden tabs mounted; tab groups, pinning, or detaching a tab into its own window; tabs in the PDF print routes.

## Decisions (confirmed by the user)

1. **All openable items can be tabs**: notes, diagrams, projects, Home and Archived.
2. **Tabs only, no split view.** "View more than 1 item at once" means several items stay open and switch instantly, as in Notion.
3. **A plain click replaces the current tab.** Ctrl/Cmd+click, middle-click, or "Open in new tab" opens a new one.

## Findings that shape the design

- There is no tab concept today. The hash route alone decides the open item (`src/renderer/src/App.tsx:30-43`: `note/:id`, `diagram/:id`, `project/:id`, `archived`, and `/`). No store holds an active id. `print/:id` and `print-project/:id/:scope` sit outside `AppShell` and must never become tabs.
- Pages read their id with `useParams()` and hold all their state locally. `NotePage` renders `NoteView key={id}`, `DiagramPage` renders `DiagramView key={id}`. Both flush their autosave on unmount and on `beforeunload` (`NotePage.tsx:199-207`, `DiagramPage.tsx:277-285`).
- Keeping several pages mounted (hidden) would be unsafe: `DiagramPage.tsx:379-392` has a window-level capture keydown listener for the tool digits; `editor/videoPlayer.ts:119` keeps a module-level `players` map; each page's header is `sticky top-0` inside one shared scrolling `<main>`.
- Layout (`components/AppShell.tsx:54-65`): `Sidebar` plus `<main className="min-w-0 flex-1 overflow-y-auto"><Outlet/></main>`. No global top bar exists; each page draws its own sticky header.
- Many places call `navigate()` or use `NavLink` already: sidebar rows (`Sidebar.tsx:122, 174, 239, 308, 501`), search (`SearchDialog.tsx:166`, `lib/search.ts:51` `hitRoute`), `ChildPageRow.tsx:33`, breadcrumbs (`NotePage.tsx:286`), Home cards (`HomePage.tsx:54, 88`), project children (`ProjectPage.tsx:243, 251`), `useCreateAndOpen.ts:14` (with `state: { fresh: true }`), `useItemActions.ts:37-48`, trash redirects (`NotePage.tsx:223`, `DiagramPage.tsx:572`, `ProjectPage.tsx:112`).
- UI preferences persist through `load*/save*(storage?)` pairs on `localStorage` in `store/layoutStore.ts`. Shortcuts are ad-hoc `window` keydown listeners with an exported predicate (`isSidebarShortcut`, `layoutStore.ts:141`; `isSearchShortcut`, `lib/search.ts:7`).
- There is no right-click menu. Sidebar rows have a hover "..." button, `components/RowMenu.tsx`, with Duplicate and Move to.
- Electron: `autoHideMenuBar: true`, so the default menu is hidden but its accelerators are still live, and the default Window menu binds Ctrl/Cmd+W to closing the window (`src/main/index.ts`). That has to be replaced for Ctrl+W to reach the page. `setWindowOpenHandler` (`index.ts:38-42`) denies every new window, so a Ctrl+click on a link must be intercepted with `preventDefault()`.
- Tests: Vitest with happy-dom; tests sit next to their sources and none render components, so logic goes in pure, exported functions.

## Design: the URL stays the source of truth, and only the active tab mounts

A tab is `{ id, path }`. The current route is always the active tab's path, and switching tabs is `navigate(tab.path)`. So:

- `NotePage`, `DiagramPage` and `ProjectPage` do not change. Switching unmounts the old page, which already saves.
- None of the hazards of several mounted pages (digit keys, `players`, shared sticky headers) arise.
- Every existing `navigate()` and `NavLink` keeps working; it just changes what the active tab shows.

## Phase 1: Tabs store (pure logic, tested)

Files: `src/renderer/src/store/tabsStore.ts` (new), `store/tabsStore.test.ts` (new).

- State: `{ tabs: Tab[]; activeId: string }`. There is always at least one tab; closing the last one leaves a single Home tab (`/`).
- Pure exported helpers: `openTab(state, path)` (inserted just right of the active tab, becomes active), `closeTab(state, id)` (if it was active, the tab to its right becomes active, else the one to its left), `setActivePath`, `cycleTab(state, ±1)`, `tabAt(state, n)` (Ctrl+9 is the last tab), `moveTab(state, from, to)`, `closeTabsFor(state, path)`.
- `tabShortcut(e)` returns `'new' | 'close' | 'next' | 'prev' | { index }` or `null`, with exact modifiers, modelled on `isSidebarShortcut`:
  - New tab: Ctrl/Cmd+T. Close tab: Ctrl/Cmd+W.
  - Next / previous: Ctrl+Tab and Ctrl+Shift+Tab, or Ctrl+PageDown and Ctrl+PageUp.
  - Jump: Ctrl/Cmd+1 to 9.
- Persistence: `loadTabs/saveTabs(storage?)` in the `layoutStore.ts` style, key `central-brain.tabs`. The saved value holds the `vaultPath`; tabs saved for another vault are ignored. Paths that `isPrintPath` matches are never saved.

## Phase 2: Route and store in sync

Files: `src/renderer/src/hooks/useTabs.ts` (new), `components/AppShell.tsx`.

- `useTabSync()`, called once in `AppShell`: on each `useLocation()` change, `setActivePath(pathname)` (print routes ignored). On first mount after a restart the app is at `/`; if the restored active tab has another path, `navigate(path, { replace: true })`.
- `useTabs()` wraps the store and `useNavigate`: `activate(id)`, `close(id)`, `openInNewTab(path, state?)` update the store and then navigate. The store never navigates.

## Phase 3: Tab strip

Files: `src/renderer/src/components/TabBar.tsx` (new), `components/AppShell.tsx`.

- Placed in the right-hand column above `<main>`, so each page's `sticky top-0` header is unaffected. Always visible, even with one tab.
- Each tab: type icon (reuse the Sidebar's note, diagram and project icons), title, and an × on hover and on the active tab. The title comes from `useVaultStore().tree` through `findNote` and `findProject` (`lib/tree.ts`) plus a diagram lookup; Home and Archived get fixed labels; an unknown id shows "Not found".
- Middle-click closes. "+" opens a Home tab. HTML5 drag and drop reorders (`moveTab`). Tabs shrink to a minimum width, then the strip scrolls horizontally and the active tab scrolls into view.
- Styled with the Loom tokens in light and dark mode.

## Phase 4: Scroll position per tab (best effort)

Files: `useTabs.ts`, `AppShell.tsx`.

- Before a switch, save `<main>`'s `scrollTop` in an in-memory `Map<tabId, number>`. After it, restore with `requestAnimationFrame` retries until `scrollHeight` is large enough, up to about 1 s. Not saved across restarts.

## Phase 5: Open in a new tab

Files: `hooks/useTabs.ts` (`useNewTabLinkProps(path)`), `components/Sidebar.tsx`, `components/RowMenu.tsx`, `components/SearchDialog.tsx`, `pages/HomePage.tsx`, `pages/ProjectPage.tsx`, `pages/NotePage.tsx`, `editor/ChildPageRow.tsx`.

- `useNewTabLinkProps(path)` returns `onClick` and `onAuxClick`: with Ctrl/Cmd or the middle button, `preventDefault()` and then `openInNewTab(path)`. Without `preventDefault`, Chromium tries to open a window, which `setWindowOpenHandler` denies.
- Apply it at the call sites listed under Findings (sidebar note, diagram, project, bookmark and Archived rows; Home cards; project children; `ChildPageRow`; breadcrumbs).
- `RowMenu.tsx`: add "Open in new tab" above Duplicate.
- `SearchDialog.tsx`: Ctrl/Cmd+Enter or Ctrl-click on a result opens `hitRoute(hit)` in a new tab.

## Phase 6: Keyboard shortcuts and the Electron menu

Files: `components/AppShell.tsx`, `src/main/index.ts`.

- A capture-phase `window` keydown listener using `tabShortcut`, in the style of the Ctrl+\ handler.
- Check conflicts: `editor/BlockTypeKeys` (which Ctrl+digit combinations it uses) and the `DiagramPage.tsx:381` digit tools, which already return on Ctrl. The exact-modifier check keeps Ctrl+Alt and Ctrl+Shift digits apart.
- `src/main/index.ts`: set an application menu built from roles (appMenu on macOS, editMenu, viewMenu, and a windowMenu without the close item), so Ctrl/Cmd+W reaches the page and copy and paste still work on macOS. Confirm at runtime that Ctrl+W no longer closes the window.
- Sandbox (browser): the browser keeps Ctrl+T, Ctrl+W and Ctrl+Tab; tabs work with the mouse. Nothing extra.

## Phase 7: Trashed or deleted items

Files: `pages/NotePage.tsx:223`, `pages/DiagramPage.tsx:572`, `pages/ProjectPage.tsx:112`.

- After trashing, call `closeTabsFor(path)` for the other tabs; the active tab already navigates away (parent, else Home).
- A restored tab whose item is gone shows the page's existing not-found state. Tabs are not pruned from the tree on their own, so archived items that can still be opened keep working.

## Risks

- **Ctrl+W and Ctrl+T in Electron** may be taken by menu accelerators; Phase 6 replaces the menu and the test is by hand.
- **Ctrl+Tab inside the note editor** could be swallowed by `KeepTabInEditor`/`BlockIndent`; the capture-phase listener has to run first, and Ctrl+PageDown/PageUp are the fallback.
- **Switching tabs drops cursor position** and any unsaved work in the last 1.5 s relies on the unmount flush; verified by hand (see below).
- **Scroll restoration** can land short on pages that load content late (diagrams are lazy-loaded); it is best effort.
- **The tab title** can lag behind a rename until the tree refreshes; it reads from the same store as the Sidebar, so it should update with it.

## Verification

1. `npm test`. `tabsStore.test.ts` covers open, close and which neighbour becomes active, closing the last tab, cycling, index jumps, move, `closeTabsFor`, a storage round trip, a vault mismatch, print paths being ignored, and the `tabShortcut` modifier cases.
2. `npm run typecheck` and `npm run lint`.
3. `npm run dev`, by hand:
   1. Ctrl-click a note, a diagram and a project, and middle-click one: each opens a new tab. A plain click replaces the current tab.
   2. Edit a note, switch tabs within 1.5 s, switch back: the edit is saved.
   3. Each tab keeps its own scroll position.
   4. Draw on a diagram, switch away and back: it is intact, and the digit tool keys act only on the visible diagram.
   5. Every shortcut, including Ctrl+W (closes the tab, not the window) and Ctrl+Tab with the editor focused.
   6. "Open in new tab" from the "..." menu; Ctrl+Enter in search.
   7. Trash an item that is open in two tabs.
   8. Drag to reorder tabs.
   9. Restart: the tabs and the active tab come back. Switch to another vault: the tabs reset.
   10. The tab strip in light and dark mode; a PDF export is unaffected.
4. `npm run dev:sandbox`: the tab strip works with the mouse.
