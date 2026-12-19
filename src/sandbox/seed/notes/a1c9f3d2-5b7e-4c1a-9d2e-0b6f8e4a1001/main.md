---
title: "Welcome to Central Brain"
---

Welcome! Central Brain keeps your notes and diagrams in one place. This is the web sandbox: it runs the real app in your browser, and **everything you make here stays in this browser**.

[TOC]

## Try the editor

- Type `/` on an empty line to open the block menu: headings, lists, tables, code, images, toggles and more.
- Select some words for the formatting toolbar, or press Ctrl+K on them to add a link.
- Drag the grip to the left of a block to move it.
- Comments stay beside the note, not inside it.

## Draw with words

A code block set to `mermaid` turns into a diagram:

```mermaid
flowchart LR
  Capture --> Organise --> Share
```

## Show a diagram in a page

Type `/` and choose **Diagram (existing)** to show a diagram here. It is a read-only view: click it to see it large, and press **Edit** to open it in its own tab.

[Welcome flow](diagram:c3e1b5f4-7d9a-4e3c-9f40-2d8bab6c3001)

<details><summary>What else can I try?</summary>

- Open **Welcome flow** under Diagrams: a diagram whose arrows stay on the same spot of each shape.
- Open the **Getting started** project and choose **Export PDF**: one page per diagram, sub-project included.
- Press Ctrl+K to search every note and diagram.
- Star this page to bookmark it, and drag the bookmarks to reorder them.
- Move a page to the trash, then restore it from Archived.
- Export a note as Markdown, or as a PDF from your browser's print dialog.

</details>

## Code and images

Press Tab inside a code block to indent, Ctrl+/ to comment a line. Tab on any other block nests it under the block above:

- Capture
  - Notes
    - Quick thoughts
    - Meeting notes
  - Diagrams
- Organise

```ts
const greet = (name: string): string => `Hello, ${name}!`
```

![The Central Brain mark](files/d4f2c6a5-8eab-4f4d-a051-3e9cbc7d4001.svg)

## Take notes from a video

Paste a YouTube link on an empty line and it becomes a player. Press **Snapshot** to save the frame you are on as an image, or **Note** to write a note at that moment. Both land below the video with a timestamp link:

https://youtu.be/dQw4w9WgXcQ

[0:43](https://youtu.be/dQw4w9WgXcQ?t=43) A note written at 0:43. Snapshots in the web version need Chrome or Edge.

## Tell us what you think

Use **Send feedback** at the top of the page or in the sidebar. It opens a short form on GitHub, and only your browser and the kind of page you were on are filled in, never what you wrote. **Reset sandbox** starts over with these samples.

[How your notes are stored](./a1c9f3d2-5b7e-4c1a-9d2e-0b6f8e4a1002/main.md)
