# Design v3: Loom restyle and a new icon

A restyle with Hallmark's Loom theme (editorial, ecru paper). It keeps every control, route and handler in v2 and changes the system under them. The tokens are in `src/renderer/src/tokens.css` (light and dark); `assets.css` points Tailwind's colour, radius, shadow and font names at them, so components pick the theme up without class edits.

- **Paper and ink.** Warm ecru page, paper steps instead of white cards, warm near-black ink. Dark mode is derived from the same hues, not inverted.
- **One accent.** A deep indigo (`oklch(34% 0.115 267)`), used as a fill, a line or a link. Blue and violet both map to it, so note and diagram rows are told apart by their icons, not by colour. Projects use an umber ink.
- **Type.** Libre Caslon Display for page titles and the note's h1 and h2 (32px and up), Hanken Grotesk for everything else, DM Mono for code. All three are bundled (`@fontsource`), so the app still works offline under the CSP.
- **Surfaces.** Square corners and no soft shadows. Menus and dialogs take a hard 3px offset in a paper step.
- **Icon.** `logo/icon.svg`: a Caslon-style C with a node leaving its opening, in ecru on indigo. `icon-16.svg` is the heavier version for 24px and below, `icon-dark.svg` swaps the colours, `mark.svg` is the bare mark (`currentColor`). The same mark is in `AppLogo` (`Icons.tsx`), `build/icon.*`, `resources/icon.png` and `src/sandbox/icon.svg`.
