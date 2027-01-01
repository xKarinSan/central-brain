import { mkdtemp, readFile, rm } from 'fs/promises'
import { request } from 'http'
import { tmpdir } from 'os'
import { join } from 'path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { itemLink } from '../../shared/itemLink'
import type { McpEvent } from '../../shared/mcp'
import { DiagramService } from '../services/DiagramService'
import { NoteService } from '../services/NoteService'
import { ProjectService } from '../services/ProjectService'
import { SearchService } from '../services/SearchService'
import { TrashService } from '../services/TrashService'
import { VaultOperations } from '../services/VaultOperations'
import { VaultService } from '../services/VaultService'
import { Bridge } from './bridge'
import { startMcpServer, type RunningServer } from './server'
import type { McpServices, ToolDeps } from './tools'

const TOKEN = 'test-token'
const SCENE = JSON.stringify({ type: 'excalidraw', version: 2, elements: [], files: {} })

let root: string
let services: McpServices
let server: RunningServer
let client: Client
let events: McpEvent[]
/** How the fake page answers a confirmation; null leaves it unanswered. */
let confirmAnswer: boolean | null
let holdAnswer: boolean
let onConfirm: () => Promise<void>
let deps: ToolDeps

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'cb-mcp-'))
  const vault = new VaultService(root)
  await vault.init()
  services = {
    vault,
    notes: new NoteService(vault),
    diagrams: new DiagramService(vault),
    projects: new ProjectService(vault),
    trash: new TrashService(vault),
    operations: new VaultOperations(vault),
    searcher: new SearchService(vault)
  }
  events = []
  confirmAnswer = true
  holdAnswer = true
  onConfirm = async () => {}
  const bridge: Bridge = new Bridge((event) => {
    events.push(event)
    if (event.type === 'hold') queueMicrotask(() => bridge.reply(event.requestId, holdAnswer))
    if (event.type === 'confirm')
      void onConfirm().then(() => {
        if (confirmAnswer !== null) bridge.reply(event.requestId, confirmAnswer)
      })
    return true
  })
  deps = {
    services: () => services,
    bridge,
    changed: vi.fn(),
    convert: async (source) => {
      if (source === 'bad') throw new Error('Parse error on line 1')
      return { json: SCENE, nodes: 2, edges: 1 }
    },
    exportItem: vi.fn(async () => ({ status: 'saved' as const, fileName: 'out.md' }))
  }
  server = await startMcpServer({ port: 0, token: TOKEN, version: '0', deps })
  client = new Client({ name: 'test', version: '0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.port}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${TOKEN}` } }
    })
  )
})

afterEach(async () => {
  await client.close()
  server.close()
  await rm(root, { recursive: true, force: true })
})

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Data = any

async function call(
  name: string,
  args: Record<string, unknown> = {}
): Promise<{ error: boolean; text: string; data: Data }> {
  const result = await client.callTool({ name, arguments: args })
  const text = (result.content as { text: string }[])[0].text
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    data = null
  }
  return { error: result.isError === true, text, data }
}

const note = async (markdown: string, title = 'Note'): Promise<string> =>
  (await call('create_note', { title, markdown })).data.id

describe('who gets in', () => {
  const status = (headers: Record<string, string>): Promise<number> =>
    new Promise((resolve, reject) => {
      const req = request(
        { host: '127.0.0.1', port: server.port, path: '/mcp', method: 'POST', headers },
        (res) => {
          res.resume()
          resolve(res.statusCode ?? 0)
        }
      )
      req.on('error', reject)
      req.end('{}')
    })
  const auth = { authorization: `Bearer ${TOKEN}` }

  it('refuses a missing or wrong token', async () => {
    expect(await status({})).toBe(401)
    expect(await status({ authorization: 'Bearer nope' })).toBe(401)
  })

  it('refuses a web page, and a host name rebound to this computer', async () => {
    expect(await status({ ...auth, origin: 'https://evil.example' })).toBe(403)
    expect(await status({ ...auth, host: `evil.example:${server.port}` })).toBe(403)
  })
})

describe('tools', () => {
  it('tells the client to search the vault when asked', () => {
    expect(client.getInstructions()).toContain('call search straight away')
  })

  it('lists every tool of the plan', async () => {
    const names = (await client.listTools()).tools.map((t) => t.name)
    expect(names).toHaveLength(18)
    expect(names).not.toContain('purge')
  })

  it('creates, reads, appends and searches notes', async () => {
    const id = await note('hello world')
    await call('append_to_note', { id, markdown: 'second paragraph' })
    const got = (await call('get_note', { id })).data
    expect(got.markdown).toContain('hello world\n\nsecond paragraph')
    expect((await call('search', { query: 'second' })).data.notes[0].id).toBe(id)
    expect(deps.changed).toHaveBeenCalled()
  })

  it('links a new child page from its parent', async () => {
    const parent = await note('top', 'Parent')
    const child = (await call('create_note', { markdown: '', parent_id: parent })).data.id
    expect((await call('get_note', { id: parent })).data.markdown).toContain(`./${child}/main.md`)
  })

  it('replaces a note only when the user approves', async () => {
    const id = await note('old')
    confirmAnswer = false
    const refused = await call('update_note', { id, markdown: 'new' })
    expect(refused.error).toBe(true)
    expect((await services.notes.read(id)).markdown).toContain('old')
    confirmAnswer = true
    expect((await call('update_note', { id, markdown: 'new' })).error).toBe(false)
    expect((await services.notes.read(id)).markdown).toContain('new')
    const shown = events.find((e) => e.type === 'confirm')
    expect(shown).toMatchObject({ confirm: { action: 'update', after: 'new' } })
  })

  it('refuses when the note changed while the user was deciding', async () => {
    const id = await note('old')
    onConfirm = async () => {
      await services.notes.save(id, 'typed meanwhile')
    }
    expect((await call('update_note', { id, markdown: 'new' })).error).toBe(true)
    expect((await services.notes.read(id)).markdown).toContain('typed meanwhile')
  })

  it('changes nothing when the open note cannot be saved', async () => {
    const id = await note('old')
    holdAnswer = false
    expect((await call('append_to_note', { id, markdown: 'x' })).error).toBe(true)
    expect((await services.notes.read(id)).markdown).not.toContain('x')
  })

  it('trashes with what is inside, only when approved, and restores', async () => {
    const parent = await note('', 'Parent')
    const child = (await call('create_note', { title: 'Child', markdown: '', parent_id: parent }))
      .data.id
    confirmAnswer = false
    expect((await call('trash_item', { id: parent })).error).toBe(true)
    expect(services.vault.getIndex()[parent].deleted).toBe(false)
    confirmAnswer = true
    expect((await call('trash_item', { id: parent })).data.trashed).toBe(2)
    expect(services.vault.getIndex()[child].deleted).toBe(true)
    expect(events.find((e) => e.type === 'confirm')).toMatchObject({
      confirm: { action: 'trash', also: ['Child'] }
    })
    expect((await call('list_archived')).data).toHaveLength(1)
    await call('restore_item', { id: parent })
    expect(services.vault.getIndex()[child].deleted).toBe(false)
  })

  it('creates a diagram in a project of the same name and shows it in a note', async () => {
    const made = (await call('create_diagram', { name: 'Flow', mermaid: 'graph TD; a-->b' })).data
    expect(services.vault.getIndex()[made.id].title).toBe('Flow')
    expect(services.vault.getIndex()[made.project_id].title).toBe('Flow')
    const id = await note('see')
    await call('insert_diagram_in_note', { note_id: id, diagram_id: made.id })
    expect((await call('get_note', { id })).data.diagram_ids).toEqual([made.id])
    expect((await call('get_diagram', { id: made.id })).data.name).toBe('Flow')
  })

  it('writes nothing when the Mermaid does not convert', async () => {
    const before = Object.keys(services.vault.getIndex()).length
    const result = await call('create_diagram', { name: 'x', mermaid: 'bad' })
    expect(result.text).toContain('Parse error')
    expect(Object.keys(services.vault.getIndex())).toHaveLength(before)
  })

  it('moves and duplicates', async () => {
    const a = await note('', 'A')
    const b = await note('', 'B')
    await call('move_item', { id: b, parent_id: a })
    expect(services.vault.getIndex()[b].parent).toBe(a)
    expect((await call('move_item', { id: a, parent_id: b })).error).toBe(true)
    const copy = (await call('duplicate_item', { id: a })).data.id
    expect(services.vault.getIndex()[copy].title).toBe('A copy')
  })

  it('rejects ids that are not items, and keeps paths out of errors', async () => {
    for (const id of ['__proto__', '../../etc', 'constructor'])
      expect((await call('get_note', { id })).error).toBe(true)
    const id = await note('x')
    await rm(services.vault.notePath(id))
    const result = await call('get_note', { id })
    expect(result.text).toBe('The operation failed.')
  })

  it('exports only in formats that fit the item', async () => {
    const id = await note('x')
    expect((await call('export_item', { id, format: 'png' })).error).toBe(true)
    expect((await call('export_item', { id, format: 'md' })).data.fileName).toBe('out.md')
  })

  it('reads each kind of item by its copied link', async () => {
    const noteId = await note('linked text')
    const made = (await call('create_diagram', { name: 'Flow', mermaid: 'graph TD; a-->b' })).data
    const got = await call('get_note', { id: itemLink('note', noteId) })
    expect(got.data.id).toBe(noteId)
    expect((await call('get_diagram', { id: itemLink('diagram', made.id) })).data.name).toBe('Flow')
    const project = await call('get_project', { id: itemLink('project', made.project_id) })
    expect(project.data).toMatchObject({
      name: 'Flow',
      diagrams: [{ id: made.id, title: 'Flow' }]
    })
    await call('insert_diagram_in_note', {
      note_id: itemLink('note', noteId),
      diagram_id: itemLink('diagram', made.id)
    })
    expect((await call('get_note', { id: noteId })).data.diagram_ids).toEqual([made.id])
  })

  it('refuses a bad link without changing anything', async () => {
    const id = await note('old')
    for (const bad of [
      `central-brain#note#${id}`,
      itemLink('diagram', id),
      itemLink('note', '00000000-0000-0000-0000-000000000000')
    ]) {
      expect((await call('append_to_note', { id: bad, markdown: 'x' })).error).toBe(true)
    }
    expect((await call('get_note', { id: 'central-brain#oops' })).text).toContain('Copy link')
    expect((await services.notes.read(id)).markdown).not.toContain('x')
  })

  it('leaves the files of a trashed item on disk', async () => {
    const id = await note('keep me')
    await call('trash_item', { id })
    expect(await readFile(services.vault.notePath(id), 'utf8')).toContain('keep me')
  })
})

describe('a client that gives up', () => {
  it('takes the dialog away, so a late approval changes nothing', async () => {
    const id = await note('keep')
    confirmAnswer = null
    const body = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'trash_item', arguments: { id } }
    })
    const req = request({
      host: '127.0.0.1',
      port: server.port,
      path: '/mcp',
      method: 'POST',
      headers: {
        authorization: `Bearer ${TOKEN}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream'
      }
    })
    req.on('error', () => {})
    req.end(body)
    await vi.waitFor(() => expect(events.some((e) => e.type === 'confirm')).toBe(true))
    req.destroy()
    await vi.waitFor(() => expect(events.some((e) => e.type === 'confirm-cancel')).toBe(true))
    const asked = events.find((e) => e.type === 'confirm')
    if (asked?.type === 'confirm') deps.bridge.reply(asked.requestId, true)
    expect(services.vault.getIndex()[id].deleted).toBe(false)
  })
})

describe('bridge', () => {
  it('cancels a dialog nobody answered, and drops an answer that comes late', async () => {
    const sent: McpEvent[] = []
    const bridge = new Bridge((e) => (sent.push(e), true))
    const answer = await bridge.ask(
      { type: 'confirm', confirm: { action: 'trash', title: 't', kind: 'note', also: [] } },
      10
    )
    expect(answer).toBe('timeout')
    expect(sent.map((e) => e.type)).toEqual(['confirm', 'confirm-cancel'])
  })

  it('says so when there is no window', async () => {
    const bridge = new Bridge(() => false)
    expect(await bridge.ask({ type: 'hold', noteIds: [] }, 10)).toBe('no-window')
  })
})
