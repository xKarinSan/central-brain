import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  HANDOFF_TTL_MS,
  HandoffError,
  HandoffSession,
  checkHandoffBody,
  createCode,
  formatPairing,
  type HandoffCookie
} from './handoff'

export const MAX_BODY_BYTES = 256 * 1024

/** What setting the cookies came to: how many were loaded, and the names of those refused. */
export interface HandoffLoaded {
  loaded: number
  failed: string[]
}

export type HandoffEnd = 'done' | 'expired' | 'locked' | 'closed'

export interface HandoffServerOptions {
  /** The host of the tab being signed in; cookies for any other site are refused or dropped. */
  host: string
  /** Gets the checked cookies. Resolves with how many were kept. */
  onCookies(url: string, cookies: HandoffCookie[]): Promise<HandoffLoaded>
  /** Called once, when the server stops for any reason. */
  onEnd?(reason: HandoffEnd): void
  ttlMs?: number
}

export interface HandoffServer {
  port: number
  pairing: string
  expiresAt: number
  close(): void
}

function send(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    Connection: 'close'
  })
  res.end(text)
}

/** The request body as text, or null when it is larger than the cap (the socket is then cut). */
function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        resolve(null)
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', () => resolve(null))
  })
}

/**
 * A short-lived server on 127.0.0.1 that takes one login from the Chrome extension (plan 11). It
 * answers only `POST /handoff` from an extension page, to its own address, with the right code.
 */
export async function startHandoffServer(options: HandoffServerOptions): Promise<HandoffServer> {
  const code = createCode()
  const ttl = options.ttlMs ?? HANDOFF_TTL_MS
  const session = new HandoffSession(code, ttl)
  let ended = false
  const timer = setTimeout(() => end('expired'), ttl)
  timer.unref()

  const end = (reason: HandoffEnd): void => {
    if (ended) return
    ended = true
    clearTimeout(timer)
    server.close()
    server.closeAllConnections()
    options.onEnd?.(reason)
  }

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const port = (server.address() as AddressInfo).port
    if (req.headers.host !== `127.0.0.1:${port}`) return send(res, 403, { error: 'forbidden' })
    const origin = req.headers.origin
    if (typeof origin !== 'string' || !origin.startsWith('chrome-extension://'))
      return send(res, 403, { error: 'forbidden' })
    if (req.url !== '/handoff') return send(res, 404, { error: 'not-found' })
    if (req.method !== 'POST') return send(res, 405, { error: 'method' })
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? ''))
      return send(res, 415, { error: 'invalid' })
    const text = await readBody(req)
    if (text === null) return send(res, 413, { error: 'too-large' })

    let body
    try {
      body = checkHandoffBody(JSON.parse(text), options.host)
    } catch (error) {
      if (error instanceof HandoffError)
        return send(res, error.code === 'wrong-site' ? 409 : 400, {
          error: error.code,
          message: error.message
        })
      return send(res, 400, { error: 'invalid' })
    }

    const result = session.check(body.code)
    if (result === 'wrong') return send(res, 403, { error: 'wrong-code' })
    if (result === 'expired') {
      send(res, 410, { error: 'expired' })
      return end('expired')
    }
    if (result === 'locked' || result === 'used') {
      send(res, 429, { error: 'locked' })
      return end('locked')
    }
    try {
      const { loaded, failed } = await options.onCookies(body.url, body.cookies)
      send(res, 200, {
        ok: true,
        count: loaded,
        kept: body.cookies.length,
        dropped: body.dropped,
        failed
      })
    } catch {
      send(res, 500, { error: 'failed' })
    }
    end('done')
  }

  const server: Server = createServer((req, res) => {
    void handle(req, res).catch(() => {
      if (!res.headersSent) send(res, 500, { error: 'failed' })
    })
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const port = (server.address() as AddressInfo).port

  return {
    port,
    pairing: formatPairing(port, code),
    expiresAt: session.expiry,
    close: () => end('closed')
  }
}
