import { randomUUID } from 'crypto'
import { readFile, rm } from 'fs/promises'
import { join } from 'path'
import {
  MAX_CLIP_MARKDOWN,
  MAX_CLIP_TITLE,
  MAX_IMAGE_BYTES,
  type Clip,
  type ClipInput
} from '../../shared/api'
import { atomicWrite } from './atomicWrite'
import { NoteService } from './NoteService'
import type { VaultService } from './VaultService'

const CLIP_DIR = join('.central-brain', 'clip')
const CLIP_FILE = 'clip.json'
/** `![alt](files/<name>)`: the only place a clip's image path is read and rewritten. */
const CLIP_IMAGE = /(!\[[^\]]*\]\()(files\/[^/)\s]+)(\))/g
const SAFE_NAME = /^[\w.-]+$/

/**
 * The one clip kept at a time (plan 10): text copied from a website plus its images, held in
 * `.central-brain/clip/` until the next capture replaces it. That folder is neither scanned nor
 * watched, so a clip never shows up as an item, in search, or as a vault change.
 */
export class ClipService {
  private current: string | null = null

  constructor(
    private readonly vault: VaultService,
    private readonly notes: NoteService
  ) {}

  private dir(): string {
    return join(this.vault.root, CLIP_DIR)
  }

  /** Starts a new clip: the old one's text and images are deleted. Resolves with the new id. */
  async begin(): Promise<string> {
    await rm(this.dir(), { recursive: true, force: true })
    this.current = randomUUID()
    return this.current
  }

  /** Stores an image in the clip's files/ folder. Resolves with `files/<name>`. */
  async addImage(bytes: Uint8Array, fileName: string): Promise<string> {
    const ext = NoteService.imageExtension(fileName)
    if (!ext) throw new Error('Unsupported image type. Use PNG, JPG, GIF, WebP or SVG.')
    if (bytes.byteLength === 0) throw new Error('The image is empty')
    if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error('The image is larger than 25 MB')
    if (!this.current) await this.begin()
    const name = `${randomUUID()}.${ext === 'jpeg' ? 'jpg' : ext}`
    await atomicWrite(join(this.dir(), 'files', name), bytes)
    return `files/${name}`
  }

  /** Keeps the clip's text. The images added since `begin` stay with it. */
  async save(input: ClipInput): Promise<Clip> {
    if (
      !input ||
      typeof input.markdown !== 'string' ||
      typeof input.title !== 'string' ||
      typeof input.sourceUrl !== 'string'
    )
      throw new Error('Invalid clip')
    if (input.markdown.length > MAX_CLIP_MARKDOWN) throw new Error('The clip is too large')
    if (!this.current) await this.begin()
    const clip: Clip = {
      id: this.current as string,
      title: input.title.trim().slice(0, MAX_CLIP_TITLE),
      sourceUrl: input.sourceUrl.slice(0, 2048),
      capturedAt: new Date().toISOString(),
      markdown: input.markdown
    }
    await atomicWrite(join(this.dir(), CLIP_FILE), JSON.stringify(clip))
    return clip
  }

  /** The clip, or null when there is none or its file is missing or damaged. */
  async read(): Promise<Clip | null> {
    try {
      const data = JSON.parse(await readFile(join(this.dir(), CLIP_FILE), 'utf8')) as Partial<Clip>
      if (
        typeof data.id !== 'string' ||
        typeof data.markdown !== 'string' ||
        typeof data.title !== 'string' ||
        typeof data.sourceUrl !== 'string' ||
        typeof data.capturedAt !== 'string'
      )
        return null
      return data as Clip
    } catch {
      return null
    }
  }

  /**
   * Copies the images the clip uses into the note and returns the Markdown pointing at the copies.
   * A clip image that is gone is turned into plain text, so the paste never holds a broken path.
   */
  async pasteInto(noteId: string): Promise<string> {
    const clip = await this.read()
    if (!clip) throw new Error('There is nothing copied from a website')
    const paths = new Set<string>()
    for (const m of clip.markdown.matchAll(CLIP_IMAGE)) paths.add(m[2])
    const copies = new Map<string, string | null>()
    for (const path of paths) {
      const name = path.slice('files/'.length)
      try {
        if (!SAFE_NAME.test(name) || name.startsWith('.')) throw new Error('bad name')
        const bytes = await readFile(join(this.dir(), 'files', name))
        copies.set(path, await this.notes.addImage(noteId, new Uint8Array(bytes), name))
      } catch {
        copies.set(path, null)
      }
    }
    return clip.markdown
      .replace(/!\[([^\]]*)\]\((files\/[^/)\s]+)\)/g, (whole, alt: string, path: string) =>
        copies.get(path) === null ? (alt ? `Image: ${alt}` : '') : whole
      )
      .replace(CLIP_IMAGE, (_whole, open: string, path: string, close: string) => {
        return `${open}${copies.get(path) ?? path}${close}`
      })
  }

  /** Creates a top-level note (or a child of `parentId`) holding the clip, titled after it. */
  async createNote(parentId?: string): Promise<string> {
    const clip = await this.read()
    if (!clip) throw new Error('There is nothing copied from a website')
    const id = await this.vault.createItem('note', parentId)
    try {
      const markdown = await this.pasteInto(id)
      await this.notes.save(id, markdown, clip.title || undefined)
    } catch (error) {
      // Leave no half-made note behind.
      await rm(this.vault.noteDir(id), { recursive: true, force: true })
      await this.vault.refresh()
      throw error
    }
    return id
  }
}
