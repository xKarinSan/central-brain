// Writes the sandbox's demo vault to src/sandbox/seed/, in the app's real vault format
// (docs/architecture.md, "Data on disk"). Run it with `npm run seed:sandbox` after changing it.
// Ids are fixed so a regenerated seed is a clean diff. Timestamps are left out on purpose: the
// vault falls back to each file's modified time, so the sample items show as "just now" on a visit.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const OUT = join(import.meta.dirname, '..', 'src', 'sandbox', 'seed')

const WELCOME = 'a1c9f3d2-5b7e-4c1a-9d2e-0b6f8e4a1001'
const STORAGE = 'a1c9f3d2-5b7e-4c1a-9d2e-0b6f8e4a1002'
const PROJECT = 'b2d0a4e3-6c8f-4d2b-8e3f-1c7a9f5b2001'
const DIAGRAM = 'c3e1b5f4-7d9a-4e3c-9f40-2d8bab6c3001'
const CHILD = 'b2d0a4e3-6c8f-4d2b-8e3f-1c7a9f5b2002'
const EXTRA = [
  ['c3e1b5f4-7d9a-4e3c-9f40-2d8bab6c3002', 'Request path', ['Browser', 'Server', 'Database']],
  ['c3e1b5f4-7d9a-4e3c-9f40-2d8bab6c3003', 'Note lifecycle', ['Draft', 'Review', 'Done', 'Archive']]
]
const IMAGE = 'd4f2c6a5-8eab-4f4d-a051-3e9cbc7d4001.svg'

const write = (path, text) => {
  const file = join(OUT, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
}

const note = (title, body) => `---\ntitle: ${JSON.stringify(title)}\n---\n\n${body}\n`

// ---- notes ----

const mark = readFileSync(
  join(import.meta.dirname, '..', 'docs', 'designs', 'v2', 'logo', 'mark.svg'),
  'utf8'
)
  .replace(/<!--[\s\S]*?-->\s*/g, '')
  .replaceAll('currentColor', '#4A57D1')

const welcome = `Welcome! Central Brain keeps your notes and diagrams in one place. This is the web sandbox: it runs the real app in your browser, and **everything you make here stays in this browser**.

[TOC]

## Try the editor

- Type \`/\` on an empty line to open the block menu: headings, lists, tables, code, images, toggles and more.
- Select some words for the formatting toolbar, or press Ctrl+K on them to add a link.
- Drag the grip to the left of a block to move it.
- Comments stay beside the note, not inside it.

## Draw with words

A code block set to \`mermaid\` turns into a diagram:

\`\`\`mermaid
flowchart LR
  Capture --> Organise --> Share
\`\`\`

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

\`\`\`ts
const greet = (name: string): string => \`Hello, \${name}!\`
\`\`\`

![The Central Brain mark](files/${IMAGE})

## Take notes from a video

Paste a YouTube link on an empty line and it becomes a player. Press **Snapshot** to save the frame you are on as an image, or **Note** to write a note at that moment. Both land below the video with a timestamp link:

https://youtu.be/dQw4w9WgXcQ

[0:43](https://youtu.be/dQw4w9WgXcQ?t=43) A note written at 0:43. Snapshots in the web version need Chrome or Edge.

## Tell us what you think

Use **Send feedback** at the top of the page or in the sidebar. It opens a short form on GitHub, and only your browser and the kind of page you were on are filled in, never what you wrote. **Reset sandbox** starts over with these samples.

[How your notes are stored](./${STORAGE}/main.md)`

write(`notes/${WELCOME}/main.md`, note('Welcome to Central Brain', welcome))
write(`notes/${WELCOME}/files/${IMAGE}`, mark)
write(
  `notes/${WELCOME}/comments.json`,
  JSON.stringify(
    {
      threads: [
        {
          id: 'thread-seed-1',
          anchor: {
            quote: 'Comments stay beside the note, not inside it.',
            prefix: '',
            suffix: ''
          },
          resolved: false,
          comments: [
            {
              id: 'comment-seed-1',
              body: 'Select any text and press the comment button to start a thread like this one.',
              createdAt: '2026-12-01T09:00:00.000Z'
            }
          ]
        }
      ]
    },
    null,
    2
  )
)

write(
  `notes/${WELCOME}/${STORAGE}/main.md`,
  note(
    'How your notes are stored',
    `In the desktop app a note is a plain Markdown file in a folder you can open with any other tool. Here the same files live in your browser's storage, so nothing leaves your device.

- A note is \`main.md\`, with its title at the top.
- A page inside another page is a link to a folder inside the parent's folder.
- Images sit in a \`files\` folder beside the note.
- Comments are in \`comments.json\`, not in the Markdown.

> Export this page as Markdown to see exactly what is saved.`
  )
)

// ---- diagram ----

let counter = 0
const base = (type, x, y, width, height, extra = {}) => ({
  id: `seed-${++counter}`,
  type,
  x,
  y,
  width,
  height,
  angle: 0,
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  fillStyle: 'solid',
  strokeWidth: 2,
  strokeStyle: 'solid',
  roughness: 1,
  opacity: 100,
  groupIds: [],
  frameId: null,
  index: null,
  roundness: null,
  seed: 1000 + counter,
  version: 1,
  versionNonce: 2000 + counter,
  isDeleted: false,
  boundElements: [],
  updated: 1,
  link: null,
  locked: false,
  ...extra
})

const text = (value, x, y, size, extra = {}) =>
  base('text', x, y, value.length * size * 0.55, size * 1.25, {
    text: value,
    originalText: value,
    fontSize: size,
    fontFamily: 5,
    textAlign: 'center',
    verticalAlign: 'middle',
    containerId: null,
    autoResize: true,
    lineHeight: 1.25,
    ...extra
  })

const W = 190
const H = 90
const GAP = 120
const names = ['Capture', 'Organise', 'Share']
const fills = ['#dbe4ff', '#e5dbff', '#d3f9d8']

const elements = []
const boxes = names.map((name, i) => {
  const box = base('rectangle', i * (W + GAP), 80, W, H, {
    backgroundColor: fills[i],
    roundness: { type: 3 }
  })
  const label = text(name, box.x + (W - name.length * 22 * 0.55) / 2, box.y + (H - 27.5) / 2, 22, {
    containerId: box.id
  })
  box.boundElements.push({ id: label.id, type: 'text' })
  return { box, label }
})

// An arrow end sits on a pivot of its shape: the middle of the right edge, then of the left.
const arrows = [0, 1].map((i) => {
  const from = boxes[i].box
  const to = boxes[i + 1].box
  const arrow = base('arrow', from.x + W, from.y + H / 2, GAP, 0, {
    points: [
      [0, 0],
      [GAP, 0]
    ],
    lastCommittedPoint: null,
    startBinding: { elementId: from.id, focus: 0, gap: 1, fixedPoint: [1, 0.5] },
    endBinding: { elementId: to.id, focus: 0, gap: 1, fixedPoint: [0, 0.5] },
    startArrowhead: null,
    endArrowhead: 'arrow',
    elbowed: false,
    roundness: { type: 2 }
  })
  from.boundElements.push({ id: arrow.id, type: 'arrow' })
  to.boundElements.push({ id: arrow.id, type: 'arrow' })
  return arrow
})

const title = text('Welcome flow', 0, 0, 28, { textAlign: 'left', verticalAlign: 'top' })

// A post-it: a plain rounded rectangle with bound text, tilted slightly (like the app's tool).
const sticky = base('rectangle', 90, 250, 220, 160, {
  angle: -0.03,
  backgroundColor: '#fff3a3',
  strokeColor: 'transparent',
  strokeWidth: 1,
  roughness: 0,
  roundness: { type: 3 }
})
const stickyText = text(
  'Drag a shape.\nThe arrows follow\nand stay on their pivots.',
  105,
  290,
  18,
  {
    containerId: sticky.id,
    angle: -0.03,
    width: 190,
    height: 80
  }
)
sticky.boundElements.push({ id: stickyText.id, type: 'text' })

for (const { box, label } of boxes) elements.push(box, label)
elements.push(...arrows, title, sticky, stickyText)

write(
  `diagrams/${DIAGRAM}/main.excalidraw`,
  JSON.stringify(
    {
      type: 'excalidraw',
      version: 2,
      source: 'central-brain',
      elements,
      appState: { viewBackgroundColor: '#ffffff' },
      files: {}
    },
    null,
    2
  ) + '\n'
)
write(
  `diagrams/${DIAGRAM}/metadata.json`,
  JSON.stringify(
    { name: 'Welcome flow', isDeleted: false, deletedDate: null, projectId: PROJECT },
    null,
    2
  ) + '\n'
)
write(
  `projects/${PROJECT}/metadata.json`,
  JSON.stringify(
    {
      name: 'Getting started',
      description: 'A sample project. Projects group diagrams, and can sit inside other projects.',
      parent: null,
      isDeleted: false,
      deletedDate: null
    },
    null,
    2
  ) + '\n'
)

// The Home thumbnail, so the card is not empty before the diagram is first saved.
const rect = (b, fill) =>
  `<rect x="${b.x}" y="${b.y}" width="${W}" height="${H}" rx="14" fill="${fill}" stroke="#1e1e1e" stroke-width="2"/>`
const thumb = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 40 ${3 * W + 2 * GAP + 40} 240" width="100%" height="100%">
${boxes.map(({ box }, i) => rect(box, fills[i])).join('\n')}
${[0, 1]
  .map((i) => {
    const x = boxes[i].box.x + W
    return `<line x1="${x}" y1="125" x2="${x + GAP}" y2="125" stroke="#1e1e1e" stroke-width="2"/>`
  })
  .join('\n')}
</svg>
`
write(`diagrams/${DIAGRAM}/thumbnail.svg`, thumb)

// A sub-project with two more diagrams, so the project PDF has several pages and a nested project.
for (const [id, name, labels] of EXTRA) {
  const els = []
  const bs = labels.map((label, i) => {
    const box = base('rectangle', i * (W + GAP), 0, W, H, {
      backgroundColor: fills[i % fills.length],
      roundness: { type: 3 }
    })
    const t = text(label, box.x + (W - label.length * 22 * 0.55) / 2, box.y + (H - 27.5) / 2, 22, {
      containerId: box.id
    })
    box.boundElements.push({ id: t.id, type: 'text' })
    return { box, t }
  })
  const arrs = bs.slice(0, -1).map(({ box: from }, i) => {
    const to = bs[i + 1].box
    const arrow = base('arrow', from.x + W, from.y + H / 2, GAP, 0, {
      points: [
        [0, 0],
        [GAP, 0]
      ],
      lastCommittedPoint: null,
      startBinding: { elementId: from.id, focus: 0, gap: 1, fixedPoint: [1, 0.5] },
      endBinding: { elementId: to.id, focus: 0, gap: 1, fixedPoint: [0, 0.5] },
      startArrowhead: null,
      endArrowhead: 'arrow',
      elbowed: false,
      roundness: { type: 2 }
    })
    from.boundElements.push({ id: arrow.id, type: 'arrow' })
    to.boundElements.push({ id: arrow.id, type: 'arrow' })
    return arrow
  })
  for (const { box, t } of bs) els.push(box, t)
  els.push(...arrs)
  write(
    `diagrams/${id}/main.excalidraw`,
    JSON.stringify(
      {
        type: 'excalidraw',
        version: 2,
        source: 'central-brain',
        elements: els,
        appState: { viewBackgroundColor: '#ffffff' },
        files: {}
      },
      null,
      2
    ) + '\n'
  )
  write(
    `diagrams/${id}/metadata.json`,
    JSON.stringify({ name, isDeleted: false, deletedDate: null, projectId: CHILD }, null, 2) + '\n'
  )
}
write(
  `projects/${CHILD}/metadata.json`,
  JSON.stringify(
    {
      name: 'Sketches',
      description: 'A project inside a project.',
      parent: PROJECT,
      isDeleted: false,
      deletedDate: null
    },
    null,
    2
  ) + '\n'
)

write('bookmarks.json', JSON.stringify({ ids: [WELCOME] }, null, 2) + '\n')

console.log('Wrote the sandbox seed to src/sandbox/seed/')
rmSync(join(OUT, '.gitkeep'), { force: true })
