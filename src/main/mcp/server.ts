import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createHash, timingSafeEqual } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { registerTools, type ToolDeps } from './tools'

const MAX_BODY_BYTES = 8 * 1024 * 1024

/** Sent to the client when it connects, so Claude knows when to reach for the vault. */
const INSTRUCTIONS =
  "Central Brain is the user's own vault of notes and diagrams. When the user asks about " +
  'something they may have written down or saved, or asks to find or look something up, call ' +
  'search straight away, without asking first. Then read what matches with get_note or ' +
  'get_diagram. If nothing matches, say so before using other sources. ' +
  'A string like central-brain#notes#<id> (or #diagrams#, #projects#) is a link the user copied ' +
  'to name one item: pass it whole as the id to get_note, get_diagram or get_project without ' +
  'searching first. If it is cut off or otherwise malformed, ask the user to copy and paste it ' +
  'again; do not guess which item was meant.'

export interface RunningServer {
  port: number
  close(): void
}

const digest = (text: string): Buffer => createHash('sha256').update(text).digest()

function refuse(res: ServerResponse, status: number, message: string): void {
  res.writeHead(status, { 'Content-Type': 'application/json', Connection: 'close' })
  res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message }, id: null }))
}

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        resolve(null)
        req.destroy()
      } else chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', () => resolve(null))
  })
}

/**
 * The MCP server (plan 13): Streamable HTTP on 127.0.0.1 only, without sessions, so each request
 * stands alone. Every request needs the token. Web pages are kept out: a browser always sends an
 * Origin with a POST, which is refused, and a rebound host name fails the Host check.
 */
export async function startMcpServer(options: {
  port: number
  token: string
  version: string
  deps: ToolDeps
}): Promise<RunningServer> {
  const expected = digest(`Bearer ${options.token}`)

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const port = (server.address() as AddressInfo).port
    const host = req.headers.host
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`)
      return refuse(res, 403, 'Forbidden')
    if (req.headers.origin !== undefined) return refuse(res, 403, 'Forbidden')
    if (!timingSafeEqual(digest(req.headers.authorization ?? ''), expected))
      return refuse(res, 401, 'Missing or wrong token')
    if (req.url !== '/mcp') return refuse(res, 404, 'Not found')
    if (req.method !== 'POST') return refuse(res, 405, 'Method not allowed')
    const text = await readBody(req)
    if (text === null) return refuse(res, 413, 'Request too large')
    let body: unknown
    try {
      body = JSON.parse(text)
    } catch {
      return refuse(res, 400, 'Invalid JSON')
    }

    const mcp = new McpServer(
      { name: 'central-brain', version: options.version },
      { instructions: INSTRUCTIONS }
    )
    registerTools(mcp, options.deps)
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true
    })
    // Closing also aborts a tool that is still waiting, so a client that gave up gets no late write.
    res.on('close', () => void mcp.close())
    await mcp.connect(transport)
    await transport.handleRequest(req, res, body)
  }

  const server = createServer((req, res) => {
    void handle(req, res).catch((error) => {
      console.error('[mcp]', error)
      if (!res.headersSent) refuse(res, 500, 'Failed')
    })
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(options.port, '127.0.0.1', resolve)
  })
  return {
    port: (server.address() as AddressInfo).port,
    close: () => {
      server.close()
      server.closeAllConnections()
    }
  }
}
