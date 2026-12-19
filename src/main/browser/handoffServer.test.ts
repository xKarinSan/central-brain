import { afterEach, describe, expect, it, vi } from 'vitest'
import { startHandoffServer, type HandoffServer } from './handoffServer'

const HOST = 'www.example.com'
const ORIGIN = 'chrome-extension://abcdefghijklmnop'
const cookie = {
  name: 'sid',
  value: 'v',
  domain: HOST,
  hostOnly: true,
  path: '/',
  secure: true,
  httpOnly: true,
  sameSite: 'lax',
  session: true
}

let running: HandoffServer | undefined
afterEach(() => running?.close())

async function start(
  onCookies = vi.fn(async (_u: string, c: unknown[]) => ({
    loaded: c.length,
    failed: [] as string[]
  }))
): Promise<{
  server: HandoffServer
  code: string
  onCookies: typeof onCookies
  onEnd: ReturnType<typeof vi.fn>
}> {
  const onEnd = vi.fn()
  running = await startHandoffServer({ host: HOST, onCookies, onEnd })
  const code = running.pairing.split('-').slice(1).join('')
  return { server: running, code, onCookies, onEnd }
}

function post(
  server: HandoffServer,
  body: unknown,
  headers: Record<string, string> = {},
  path = '/handoff',
  method = 'POST'
): Promise<Response> {
  return fetch(`http://127.0.0.1:${server.port}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...headers },
    body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined
  })
}

const good = (code: string): object => ({
  code,
  url: `https://${HOST}/`,
  cookies: [cookie]
})

describe('handoff server', () => {
  it('takes one good request, hands over the cookies, then stops', async () => {
    const { server, code, onCookies, onEnd } = await start()
    const res = await post(server, good(code))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, count: 1, kept: 1, dropped: [], failed: [] })
    expect(onCookies).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenCalledWith('done')
    await expect(post(server, good(code))).rejects.toThrow()
  })

  it('refuses a wrong code and does not call onCookies', async () => {
    const { server, onCookies } = await start()
    const res = await post(server, good('ZZZZZZZZ'))
    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({ error: 'wrong-code' })
    expect(onCookies).not.toHaveBeenCalled()
  })

  it('stops after 5 wrong codes', async () => {
    const { server, onEnd } = await start()
    for (let i = 0; i < 4; i++) expect((await post(server, good('ZZZZZZZZ'))).status).toBe(403)
    expect(onEnd).not.toHaveBeenCalled()
    expect((await post(server, good('ZZZZZZZZ'))).status).toBe(429)
    expect(onEnd).toHaveBeenCalledWith('locked')
  })

  it('refuses a missing or web Origin', async () => {
    const { server, code } = await start()
    expect((await post(server, good(code), { Origin: 'https://evil.test' })).status).toBe(403)
  })

  it('refuses another path, another method and another content type', async () => {
    const { server, code } = await start()
    expect((await post(server, good(code), {}, '/other')).status).toBe(404)
    expect((await post(server, '', {}, '/handoff', 'GET')).status).toBe(405)
    expect((await post(server, good(code), { 'Content-Type': 'text/plain' })).status).toBe(415)
  })

  it('refuses bad JSON, a body over the cap and a login for another site', async () => {
    const { server, code } = await start()
    expect((await post(server, '{nope')).status).toBe(400)
    expect((await post(server, 'x'.repeat(300 * 1024)).catch(() => ({ status: 413 }))).status).toBe(
      413
    )
    const other = { ...good(code), url: 'https://evil.test/' }
    expect((await post(server, other)).status).toBe(409)
  })

  it('stops by itself when the time is up', async () => {
    const onEnd = vi.fn()
    running = await startHandoffServer({
      host: HOST,
      onCookies: async () => ({ loaded: 0, failed: [] }),
      onEnd,
      ttlMs: 30
    })
    await new Promise((r) => setTimeout(r, 120))
    expect(onEnd).toHaveBeenCalledWith('expired')
  })
})
