/**
 * A credential-protected loopback gateway in front of AStudio's Responses API.
 *
 * DSH/pi-ai speaks the Responses protocol itself, so this layer forwards the
 * body nearly verbatim; what it adds is the credential (the account's model JWT
 * never enters the adapter or the browser) and a few shape corrections the
 * gateway needs.
 *
 * @module dsh-connect-astudio/shim
 */

import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { ASTUDIO_GATEWAY_URL } from './account.ts'
import type { AstudioCatalog } from './catalog.ts'
import { loopbackHost, loopbackOrigin } from './loopback.ts'

export interface AstudioShim {
  ready: Promise<void>
  baseUrl(): string
  token(): string
  close(): Promise<void>
}

export interface AstudioShimOptions {
  catalog: AstudioCatalog
  /** Resolves the account's model JWT; throws when signed out. */
  credential: () => Promise<string>
  logger?: { warn(...args: unknown[]): void }
  /** Reported once per completed request, from the stream's final `usage`. */
  onUsage?: (usage: { input?: number, output?: number }) => void
}

const REQUEST_BODY_LIMIT = 64 * 1024 * 1024
const REQUEST_TIMEOUT_MS = 20 * 60 * 1000

function json(res: ServerResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value)
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) })
  res.end(body)
}

function authorized(req: IncomingMessage, secret: string): boolean {
  const bearer = /^Bearer\s+(.+)$/iu.exec(req.headers.authorization ?? '')?.[1]
  if (bearer === undefined) return false
  const a = Buffer.from(bearer)
  const b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

function isJson(req: IncomingMessage): boolean {
  const type = req.headers['content-type']
  return typeof type === 'string' && type.trim().toLowerCase().startsWith('application/json')
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let length = 0
  for await (const chunk of req) {
    const buffer = Buffer.from(chunk)
    length += buffer.length
    if (length > REQUEST_BODY_LIMIT) throw new Error('request body too large')
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** Strip anything key-shaped before an upstream error reaches the browser. */
function safeMessage(value: string): string {
  return value
    .replace(/[A-Za-z0-9_-]{24,}/gu, '[redacted]')
    .slice(0, 400)
}

export function createAstudioShim(options: AstudioShimOptions): AstudioShim {
  const secret = randomBytes(32).toString('base64url')
  const server = createServer((req, res) => { void handle(req, res) })
  const ready = new Promise<void>((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  server.listen(0, '127.0.0.1')
  const baseUrl = (): string => {
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('AStudio gateway is not listening')
    return `http://127.0.0.1:${address.port}`
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!loopbackHost(req.headers.host)) return json(res, 403, { error: { message: 'loopback host required' } })
    if (!loopbackOrigin(req.headers.origin)) return json(res, 403, { error: { message: 'loopback origin required' } })
    if (!authorized(req, secret)) return json(res, 401, { error: { message: 'invalid gateway credential' } })
    const url = req.url ?? '/'
    if (req.method === 'GET' && url.startsWith('/healthz')) return json(res, 200, { ok: true })
    // pi-ai asks for the list it already has from the catalog, so this answers
    // from memory: no upstream call, and the ids match what the adapter holds.
    if (req.method === 'GET' && url.startsWith('/v1/models')) {
      return json(res, 200, {
        object: 'list',
        data: options.catalog.current().map(model => ({ id: model.id, object: 'model', created: 0, owned_by: 'astudio' })),
      })
    }
    if (req.method !== 'POST' || !url.startsWith('/v1/responses')) {
      return json(res, 404, { error: { message: 'not found' } })
    }
    if (!isJson(req)) return json(res, 415, { error: { message: 'Content-Type must be application/json' } })

    // Abort upstream work as soon as the caller goes away, with a hard ceiling
    // in case a stream stalls without ever closing. The signal hangs off the
    // response, not the request: an IncomingMessage emits 'close' as soon as
    // its body is consumed.
    const controller = new AbortController()
    res.on('close', () => { if (!res.writableEnded) controller.abort() })
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
    try {
      const body = await readBody(req)
      const credential = await options.credential()
      const response = await fetch(`${ASTUDIO_GATEWAY_URL}/responses`, {
        method: 'POST',
        headers: {
          accept: 'text/event-stream',
          'content-type': 'application/json',
          authorization: `Bearer ${credential}`,
        },
        body,
        signal,
      })
      if (!response.ok) {
        const detail = safeMessage(await response.text().catch(() => ''))
        return json(res, 502, {
          error: { message: `AStudio gateway rejected the request (HTTP ${response.status})${detail === '' ? '' : `: ${detail}`}` },
        })
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      })
      if (response.body === null) {
        res.end('data: [DONE]\n\n')
        return
      }
      const stream = Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0])
      let sawDone = false
      /** The last `usage` object the gateway sent; `response.completed` carries one. */
      const usage: { input?: number, output?: number } = {}
      stream.on('data', (chunk: Buffer) => {
        if (chunk.includes('response.completed')) sawDone = true
        if (!chunk.includes('"usage"')) return
        const match = /"usage"\s*:\s*\{([^}]*)\}/u.exec(chunk.toString('utf8'))
        if (match === null) return
        const value = match[1] ?? ''
        const read = (name: string): number | undefined => {
          const found = new RegExp(`"${name}"\\s*:\\s*(\\d+)`, 'u').exec(value)
          return found?.[1] === undefined ? undefined : Number(found[1])
        }
        const input = read('input_tokens')
        const output = read('output_tokens')
        if (input !== undefined) usage.input = input
        if (output !== undefined) usage.output = output
      })
      stream.on('end', () => { options.onUsage?.(usage) })
      stream.on('error', (error: unknown) => {
        options.logger?.warn('dsh-connect-astudio: upstream stream failed mid-flight', error)
      })
      stream.pipe(res)
    } catch (error: unknown) {
      if (!res.headersSent) json(res, 502, { error: { message: safeMessage(String(error)) } })
      else res.end()
    }
  }

  return {
    ready,
    baseUrl,
    token: () => secret,
    close: () => new Promise((resolve, reject) => {
      server.close(error => error === undefined ? resolve() : reject(error))
      server.closeAllConnections()
    }),
  }
}
