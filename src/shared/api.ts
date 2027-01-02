import type { McpEvent, McpStatus } from './mcp'
/** IPC contract shared by main, preload and renderer. Add new channels here first. */

export interface AppInfo {
  name: string
  version: string
  platform: NodeJS.Platform
}

export type ItemType = 'note' | 'diagram' | 'project'

/** One entry of `.central-brain/index.json`. */
export interface IndexEntry {
  type: ItemType
  title: string
  parent: string | null
  deleted: boolean
  /** ISO timestamp. Always set when `deleted` is true. */
  deletedAt?: string
  /** ISO timestamp. */
  lastUpdatedAt?: string
}

export type VaultIndex = Record<string, IndexEntry>

export interface NoteNode {
  id: string
  title: string
  children: NoteNode[]
}

export interface DiagramItem {
  id: string
  title: string
  /** The live project the diagram is in, or null when it is not filed in one. */
  projectId: string | null
}

/** A project in the sidebar tree: sub-projects and the diagrams directly inside it. */
export interface ProjectNode {
  id: string
  title: string
  children: ProjectNode[]
  diagrams: DiagramItem[]
}

export interface VaultTree {
  notes: NoteNode[]
  /** Every live diagram, flat. */
  diagrams: DiagramItem[]
  /** Live top-level projects with everything inside them. */
  projects: ProjectNode[]
  archivedCount: number
}

export interface RecentNote {
  id: string
  title: string
  /** Title of the parent note, or null for a top-level note. */
  parentTitle: string | null
  /** Number of live descendants. */
  subPageCount: number
  /** ISO timestamp. */
  lastUpdatedAt: string
}

export interface RecentDiagram {
  id: string
  title: string
  /** ISO timestamp. */
  lastUpdatedAt: string
}

/** Home page data, each list sorted by last edited, newest first. */
export interface HomeData {
  recentNotes: RecentNote[]
  recentDiagrams: RecentDiagram[]
}

/** One search result. */
export interface SearchHit {
  id: string
  type: ItemType
  title: string
  /**
   * Where it lives, top level first: the parent pages of a note, or the projects around a diagram
   * or project. Empty at the top level.
   */
  path: string[]
  /** Text around the match when the words were found in the content, not the title or path. */
  snippet: string | null
  /** ISO timestamp. */
  lastUpdatedAt: string
}

/** Search results in two groups, each sorted by last modified, newest first. */
export interface SearchResults {
  query: string
  notes: SearchHit[]
  /** Diagrams and projects. */
  diagrams: SearchHit[]
}

/** Longest search query accepted, in characters. */
export const MAX_SEARCH_QUERY = 200

export type ArchivedFilter = 'all' | 'notes' | 'diagrams'

/** One Archived row: an item trashed on its own, or the top of a trashed subtree. */
export interface ArchivedItem {
  id: string
  type: ItemType
  title: string
  /** Titles of the ancestors, top-level first. Empty for top-level notes and for diagrams. */
  parentPath: string[]
  /** Descendants that go with this item on restore or permanent delete. */
  subPageCount: number
  /** ISO timestamp. */
  deletedAt: string
}

/** A project's editable fields. */
export interface ProjectContent {
  id: string
  name: string
  description: string
  deleted: boolean
}

/** A note's editable content. The title is separate from the Markdown body. */
export interface NoteContent {
  id: string
  title: string
  markdown: string
  deleted: boolean
}

/**
 * Where a comment is attached: the text it was made on, with a little text on either side so the
 * same words elsewhere in the note are not mistaken for it. Re-found by search each time the note
 * is opened, since the Markdown itself carries no comment marks.
 */
export interface CommentAnchor {
  quote: string
  prefix: string
  suffix: string
}

export interface NoteComment {
  id: string
  body: string
  /** ISO timestamp. */
  createdAt: string
  /** ISO timestamp, set once the comment has been edited. */
  editedAt?: string
}

/** A conversation about one piece of text. */
export interface CommentThread {
  id: string
  anchor: CommentAnchor
  resolved: boolean
  /** At least one, oldest first. */
  comments: NoteComment[]
}

/** The contents of a note's `comments.json`. */
export interface NoteComments {
  threads: CommentThread[]
}

/** The query parameter that tells one embedded player from another. */
export const VIDEO_FRAME_PARAM = 'cbframe'

/** A frame of a video: PNG bytes at the video's own size, and its time in seconds. */
export interface VideoFrame {
  png: Uint8Array
  seconds: number
}

/** A region of the window, in CSS pixels. */
export interface VideoRect {
  x: number
  y: number
  width: number
  height: number
}

/** What a link's page says about itself (Open Graph), for the preview card. */
export interface LinkPreview {
  /** The link, without its #fragment. */
  url: string
  title: string
  description: string
  /** Hostname without a leading "www.". */
  host: string
  /** The page image as a data: URI, or null. Fetched by the app so the renderer's CSP stays strict. */
  image: string | null
}

/** `pdf-zip` is a zip of one PDF per page, for a page and all its live child pages. */
export type ExportFormat = 'md' | 'pdf' | 'pdf-zip'

/** The outcome of importing an Excalidraw file. */
export type DiagramImportResult =
  | { status: 'imported'; id: string }
  | { status: 'canceled' }
  | { status: 'invalid'; fileName: string }

/** The most `.excalidraw` files one batch import takes. */
export const MAX_IMPORT_FILES = 200

/** One `.excalidraw` file the renderer has read: its name and its text. */
export interface DiagramImportFile {
  name: string
  json: string
}

/** A folder of `.excalidraw` files, which becomes a project named after it. */
export interface DiagramImportFolder {
  name: string
  files: DiagramImportFile[]
  /** Sub-folders, which become child projects. */
  folders: DiagramImportFolder[]
}

/**
 * What a batch import is given. A loose file gets a project of its own, named after it (as for a
 * single import). A folder becomes a project with the same name and an empty description, its
 * files keep their names, and its sub-folders become child projects.
 */
export interface DiagramImportTree {
  files: DiagramImportFile[]
  folders: DiagramImportFolder[]
}

/** The outcome of a batch import. */
export interface DiagramImportManyResult {
  imported: number
  /** Files that could not be imported, with why. The rest were imported anyway. */
  failed: { name: string; reason: string }[]
  /** What to open: the diagram when one loose file came in, otherwise the first folder's project. */
  open: { kind: 'diagram' | 'project'; id: string } | null
}

/** One page of a project's PDF: a diagram, and the projects it sits in (the exported project first). */
export interface ProjectPdfPage {
  diagramId: string
  diagramName: string
  projectPath: string[]
}

/** A diagram's scene file as text, plus its name. The renderer parses the scene. */
export interface DiagramContent {
  id: string
  name: string
  /** The `.excalidraw` JSON, as stored. */
  json: string
  deleted: boolean
}

export type DiagramExportFormat = 'excalidraw' | 'png'

/** The outcome of an export. `fileName` is only the name, never a path. */
export type ExportResult =
  | {
      status: 'saved'
      fileName: string
      /** Titles of pages left out because they could not be turned into a PDF (zip export only). */
      skipped?: string[]
    }
  | { status: 'canceled' }

/** Image formats a note accepts, by lowercase file extension (no dot). */
export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'] as const

/** Largest image a note accepts, in bytes. */
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024

/** Scheme that serves note images to the renderer: cb-asset://note/<noteId>/files/<name>. */
export const ASSET_SCHEME = 'cb-asset'

export type VaultStatus =
  /** The vault folder is missing or unreadable: show the re-pick screen. */
  { state: 'unavailable'; path: string } | { state: 'ready'; path: string }

/** What a vault change event means: files changed on disk, or the vault folder went away. */
export type VaultChange = 'changed' | 'unavailable'

/**
 * The one clip kept at a time (plan 10): content copied from a website, held in the vault's
 * `.central-brain/clip/` until the next capture replaces it. Its images are in that folder's
 * `files/`, and the Markdown names them as `files/<name>`.
 */
export interface Clip {
  id: string
  title: string
  sourceUrl: string
  /** ISO time of the capture. */
  capturedAt: string
  markdown: string
}

/** What the renderer hands over to keep as the clip. */
export interface ClipInput {
  markdown: string
  title: string
  sourceUrl: string
}

export const MAX_CLIP_MARKDOWN = 5 * 1024 * 1024
export const MAX_CLIP_TITLE = 500
/** Attribute on the clipboard HTML of a copied clip, holding the clip's id. */
export const CLIP_MARKER_ATTR = 'data-cb-clip'

/**
 * A step of picking elements in a web page, like the browser's inspect-element tool. Positions are
 * fractions (0 to 1) of the page's visible area, so the app's zoom and the page's size never matter.
 */
export type BrowserPickOp =
  /** Outlines the element under the point, without selecting it. */
  | { op: 'hover'; fx: number; fy: number }
  /** Selects the element under the point (`add`: keeps what is selected). */
  | { op: 'point'; fx: number; fy: number; add: boolean }
  /** Selects what lies inside a rectangle. */
  | { op: 'rect'; fx0: number; fy0: number; fx1: number; fy1: number }
  /** Widens the last selected element to its parent, or narrows it to its first child. */
  | { op: 'relation'; to: 'parent' | 'child' }
  /** Scrolls the page. */
  | { op: 'scroll'; dx: number; dy: number }
  /** Where the selection is now (after a scroll). */
  | { op: 'boxes' }
  | { op: 'clear' }

export interface PickBox {
  fx: number
  fy: number
  fw: number
  fh: number
}

export interface PickResult {
  /** The hovered element's box for `hover`, otherwise the box of every selected element. */
  boxes: PickBox[]
  /** Tag of the last picked or hovered element, e.g. "p" or "div.article". */
  label: string
  /** How many elements are selected. */
  count: number
}

/** A key pressed while a browser tab's page had the focus, passed on for the app's shortcuts. */
export interface BrowserShortcut {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  altKey: boolean
}

/** What a capture reads out of a page: its HTML and the images already stored in the clip. */
export interface BrowserCapture {
  title: string
  url: string
  /** The selected elements as simple HTML. Images carry `cbclip:<key>` in place of their address. */
  html: string
  /**
   * For each `cbclip:<key>`: the clip's `files/<name>` path (null when the image could not be kept)
   * and the address it came from, for a link in its place.
   */
  images: Record<string, { path: string | null; url: string }>
}

/** A started sign-in through Chrome (plan 11): what to show the user while they sign in there. */
export interface BrowserHandoff {
  /** The code to type into the Chrome extension, e.g. `51234-ABCD-EFGH`. */
  pairing: string
  /** The site being signed in to. */
  host: string
  /** When the code stops working, in ms since the epoch. */
  expiresAt: number
}

/** How a sign-in through Chrome ended. `error` is empty when the cookies were loaded. */
export interface BrowserHandoffDone {
  guestId: number
  /** How many cookies were loaded into the tab's session. */
  count: number
  error: string
}

export const IpcChannels = {
  mcpStatus: 'mcp:status',
  mcpSetEnabled: 'mcp:setEnabled',
  mcpNewToken: 'mcp:newToken',
  /** The page's answer to an McpEvent that has a requestId. */
  mcpReply: 'mcp:reply',
  /** Sent from main to the page with an McpEvent. */
  mcpEvent: 'mcp:event',
  appGetInfo: 'app:getInfo',
  updateReady: 'update:ready',
  updateInstall: 'update:install',
  /** Sent from main to the renderer with the version of an update that has downloaded. */
  updateDownloaded: 'update:downloaded',
  vaultGetStatus: 'vault:getStatus',
  vaultPickFolder: 'vault:pickFolder',
  vaultGetTree: 'vault:getTree',
  vaultCreate: 'vault:create',
  vaultGetHome: 'vault:getHome',
  vaultTrash: 'vault:trash',
  vaultRestore: 'vault:restore',
  vaultPurge: 'vault:purge',
  vaultMove: 'vault:move',
  vaultDuplicate: 'vault:duplicate',
  vaultListArchived: 'vault:listArchived',
  vaultSearch: 'vault:search',
  noteRead: 'note:read',
  noteSave: 'note:save',
  noteAddImage: 'note:addImage',
  linkPreview: 'link:preview',
  videoCapture: 'video:capture',
  videoFrame: 'video:frame',
  browserPick: 'browser:pick',
  browserCapture: 'browser:capture',
  /** Sent from main to the renderer with a BrowserShortcut. */
  browserShortcut: 'browser:shortcut',
  browserHandoffStart: 'browser:handoffStart',
  browserHandoffCancel: 'browser:handoffCancel',
  /** Sent from main to the renderer with a BrowserHandoffDone. */
  browserHandoffDone: 'browser:handoffDone',
  clipBegin: 'clip:begin',
  clipAddImage: 'clip:addImage',
  clipSave: 'clip:save',
  clipRead: 'clip:read',
  clipPasteInto: 'clip:pasteInto',
  clipCreateNote: 'clip:createNote',
  noteExport: 'note:export',
  noteCommentsRead: 'note:comments:read',
  noteCommentsSave: 'note:comments:save',
  diagramRead: 'diagram:read',
  diagramSave: 'diagram:save',
  diagramExport: 'diagram:export',
  diagramThumbnail: 'diagram:thumbnail',
  diagramImport: 'diagram:import',
  diagramImportMany: 'diagram:import-many',
  projectRead: 'project:read',
  projectUpdate: 'project:update',
  projectPdfPlan: 'project:pdf-plan',
  projectExportPdf: 'project:export-pdf',
  vaultRevealInFolder: 'vault:revealInFolder',
  bookmarksList: 'bookmarks:list',
  bookmarksSet: 'bookmarks:set',
  /** Sent from main to the renderer with a VaultChange when the vault changed outside the app. */
  vaultChanged: 'vault:changed'
} as const

/** Shape of `window.api`, implemented in preload and handled in main. */
export interface Api {
  /** The MCP server that lets the user's own Claude work with the vault (plan 13). */
  mcp: {
    status(): Promise<McpStatus>
    setEnabled(enabled: boolean): Promise<McpStatus>
    /** Replaces the token; clients set up with the old one stop working. */
    newToken(): Promise<McpStatus>
    reply(requestId: string, ok: boolean): Promise<void>
    onEvent(listener: (event: McpEvent) => void): () => void
  }
  app: {
    getInfo(): Promise<AppInfo>
  }
  /** Auto-update of the installed Windows app (plan 15). */
  update: {
    /** The version that has downloaded and is waiting to be installed, or null. */
    ready(): Promise<string | null>
    /** Quits, installs the downloaded update and opens the app again. */
    install(): Promise<void>
    onReady(listener: (version: string) => void): () => void
  }
  note: {
    read(id: string): Promise<NoteContent>
    /** Atomic save. Pass `title` to rename. Resolves with the new lastUpdatedAt (ISO). */
    save(id: string, markdown: string, title?: string): Promise<string>
    /**
     * Stores an image in `files/` beside the note's main.md. `fileName` only supplies the extension
     * (png, jpg, gif, webp or svg). Resolves with the relative path to put in the Markdown.
     */
    addImage(id: string, bytes: Uint8Array, fileName: string): Promise<string>
    /**
     * Exports the note after the native Save As dialog. Markdown writes the .md plus its images in
     * a folder beside it; PDF is a print-styled render of the page.
     */
    export(id: string, format: ExportFormat): Promise<ExportResult>
    /** The note's comments, or none. Damaged threads in the file are left out. */
    readComments(id: string): Promise<NoteComments>
    /** Replaces the note's comments. The file is removed when there are none. */
    saveComments(id: string, comments: NoteComments): Promise<void>
  }
  diagram: {
    read(id: string): Promise<DiagramContent>
    /**
     * Atomic save of the scene JSON. Pass `name` to rename (the folder stays). `thumbnail` is the
     * SVG shown on Home: text to set it, null to clear it, undefined to keep it. Resolves with the
     * new lastModified (ISO).
     */
    save(id: string, json: string, name?: string, thumbnail?: string | null): Promise<string>
    /**
     * Exports after the native Save As dialog. `.excalidraw` copies the saved scene; PNG writes the
     * `png` bytes the renderer drew (required for PNG).
     */
    export(id: string, format: DiagramExportFormat, png?: Uint8Array): Promise<ExportResult>
    /** The cached Home thumbnail (SVG text), or null when there is none yet. */
    thumbnail(id: string): Promise<string | null>
    /**
     * Creates a diagram from the text of an `.excalidraw` file the renderer read. `invalid` means
     * the name does not end in `.excalidraw`, or the text is not an Excalidraw scene or is too large.
     */
    import(json: string, fileName: string): Promise<DiagramImportResult>
    /**
     * Imports several files, or folders of them, in one go. A file that cannot be imported is
     * skipped and listed; the others still come in. At most MAX_IMPORT_FILES files.
     */
    importMany(tree: DiagramImportTree): Promise<DiagramImportManyResult>
  }
  project: {
    read(id: string): Promise<ProjectContent>
    /** Renames and/or sets the description. Omitted fields stay as they are. */
    update(id: string, changes: { name?: string; description?: string }): Promise<void>
    /**
     * The diagrams of a PDF of this project, in page order: its own, then those of each sub-project
     * (when `includeChildren`). Diagrams and projects in the trash are left out.
     */
    pdfPlan(id: string, includeChildren: boolean): Promise<ProjectPdfPage[]>
    /** Exports the project's diagrams as one PDF, a page each. Rejects when there is nothing to export. */
    exportPdf(id: string, includeChildren: boolean): Promise<ExportResult>
  }
  bookmarks: {
    /** Bookmarked notes and diagrams in order. Items in the trash are left out. */
    list(): Promise<string[]>
    /**
     * Saves the bookmarks in this order. Resolves with the list as stored: unknown ids and repeats
     * are dropped.
     */
    set(ids: string[]): Promise<string[]>
  }
  video: {
    /**
     * The picture of the video in a player on the page, with none of YouTube's own controls over it,
     * and the time it is from. `key` is the one the player's address carries (`VIDEO_FRAME_PARAM`).
     * Null when the player has no frame yet. Rejects in the web sandbox.
     */
    frame(key: string): Promise<VideoFrame | null>
    /**
     * Captures the pixels of a region of the app window (CSS pixels, inside the window) as a PNG.
     * It is how a video snapshot is taken, since a cross-origin player cannot be drawn to a canvas.
     * Rejects in the web sandbox, which captures the tab in the page instead.
     */
    capture(rect: VideoRect): Promise<Uint8Array>
  }
  browser: {
    /**
     * One step of picking elements in the web page of a browser tab (`guestId` is the tab's
     * webContents id). Rejects when the page is not one of this window's browser tabs, and in the
     * web sandbox.
     */
    pick(guestId: number, op: BrowserPickOp): Promise<PickResult>
    /**
     * Reads the selected elements, stores their images in a new clip, and resolves with the HTML.
     * Rejects when nothing is selected, and in the web sandbox.
     */
    capture(guestId: number): Promise<BrowserCapture>
    /**
     * Called for the app's shortcuts (tabs, search) pressed while a web page has the focus, since a
     * page swallows its keys. Returns an unsubscribe function.
     */
    onShortcut(listener: (shortcut: BrowserShortcut) => void): () => void
    /**
     * Opens the tab's page in the user's own Chrome and waits for the Central Brain extension to
     * send that site's cookies (plan 11), since Google refuses to sign in inside the app. Rejects
     * when the page is not one of this window's tabs, and in the web sandbox.
     */
    handoffStart(guestId: number): Promise<BrowserHandoff>
    /** Stops waiting for the extension and closes its local address. */
    handoffCancel(): Promise<void>
    /** Called when a sign-in through Chrome ends. Returns an unsubscribe function. */
    onHandoffDone(listener: (done: BrowserHandoffDone) => void): () => void
  }
  clip: {
    /** Starts a new clip, deleting the old one. Resolves with the new clip's id. */
    begin(): Promise<string>
    /** Stores an image in the clip's `files/` folder. Resolves with `files/<name>`. */
    addImage(bytes: Uint8Array, fileName: string): Promise<string>
    /** Keeps the clip's text. Resolves with the saved clip. */
    save(input: ClipInput): Promise<Clip>
    /** The clip, or null when there is none. */
    read(): Promise<Clip | null>
    /**
     * Copies the clip's images into the note and resolves with the Markdown that uses them. The
     * caller inserts it at the cursor.
     */
    pasteInto(noteId: string): Promise<string>
    /** Creates a note holding the clip, titled after it. Resolves with the note's id. */
    createNote(parentId?: string): Promise<string>
  }
  link: {
    /** Open Graph data for a web link, cached. Null when there is nothing to show or no connection. */
    preview(url: string): Promise<LinkPreview | null>
  }
  vault: {
    /** Shows the note's or diagram's file in the system file manager. */
    revealInFolder(id: string): Promise<void>
    getStatus(): Promise<VaultStatus>
    /** Opens the native folder picker. Resolves with the new status (unchanged if cancelled). */
    pickFolder(): Promise<VaultStatus>
    getTree(): Promise<VaultTree>
    getHome(): Promise<HomeData>
    /** Soft delete: the item and all its descendants move to Archived. */
    trash(id: string): Promise<void>
    /** Restores the item and all its descendants (and any trashed ancestors, so it is reachable). */
    restore(id: string): Promise<void>
    /** Permanent delete of an archived item and its descendants. Cannot be undone. */
    purge(id: string): Promise<void>
    /**
     * Moves an item to a new parent. A note goes under another note (or to the top with null); a
     * project under another project (or to the top); a diagram into a project. Moving into itself
     * or into what it contains is refused.
     */
    move(id: string, parentId: string | null): Promise<void>
    /** Copies an item and everything live inside it under new uuids. Resolves with the copy's id. */
    duplicate(id: string): Promise<string>
    listArchived(filter: ArchivedFilter): Promise<ArchivedItem[]>
    /**
     * Live notes, diagrams and projects whose title, location or content contains every word of the
     * query. An empty query lists everything, most recent first.
     */
    search(query: string): Promise<SearchResults>
    /**
     * Called when files changed outside the app ('changed': refetch the tree) or the vault folder
     * went away ('unavailable': refetch the status). Returns an unsubscribe function.
     */
    onChanged(listener: (change: VaultChange) => void): () => void
    /** Creates an untitled note (optionally a child of `parentId`) or diagram. Resolves with the new id. */
    create(type: ItemType, parentId?: string): Promise<string>
  }
}
