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

import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { StringDecoder } from 'node:string_decoder'
import { ASTUDIO_CLIENT_VERSION, ASTUDIO_GATEWAY_URL, ASTUDIO_STUDIO_VERSION, studioClientType } from './account.ts'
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

/**
 * A single SSE line beyond this length is dropped instead of buffered.
 *
 * The `data:` payload sits on one line, so a runaway frame is a runaway line.
 * The counter it would have carried is not worth unbounded memory.
 */
const SSE_LINE_LIMIT = 8 * 1024 * 1024

/**
 * One non-negative integer counter.
 *
 * Only a number or a decimal string counts: `Number(null)` and `Number('')` are
 * both 0, which would record a reading the gateway never sent.
 */
function counter(value: unknown): number | undefined {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined
  if (typeof value === 'string' && !/^\d+$/u.test(value.trim())) return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : undefined
}

/**
 * The token counters one Responses event carries, when it carries any.
 *
 * Read by field name rather than by scraping the object text: the usage object
 * nests `input_tokens_details` / `output_tokens_details` inside itself, so a
 * regex that stops at the first `}` terminates early and never reaches
 * `output_tokens` — which is exactly how this counter read zero for every call.
 */
function usageCounters(event: unknown): { input?: number, output?: number } | undefined {
  if (typeof event !== 'object' || event === null || Array.isArray(event)) return undefined
  const record = event as Record<string, unknown>
  // `response.completed` nests the finished response; a bare `usage` at the top
  // level is also read, because the exact envelope is the gateway's to change.
  const nested = record.response
  const owners = typeof nested === 'object' && nested !== null && !Array.isArray(nested)
    ? [nested as Record<string, unknown>, record]
    : [record]
  for (const owner of owners) {
    const usage = owner.usage
    if (typeof usage !== 'object' || usage === null || Array.isArray(usage)) continue
    const counters = usage as Record<string, unknown>
    const input = counter(counters.input_tokens)
    const output = counter(counters.output_tokens)
    if (input === undefined && output === undefined) continue
    return { ...input === undefined ? {} : { input }, ...output === undefined ? {} : { output } }
  }
  return undefined
}

/**
 * Follow one Responses event stream and remember its token counters.
 *
 * The transport splits frames at arbitrary byte offsets, so frames are
 * reassembled line by line and parsed as JSON rather than matched as text. The
 * returned function reports what was seen; it is called once the stream ends.
 */
export function observeUsage(stream: Readable): () => { input?: number, output?: number } {
  const usage: { input?: number, output?: number } = {}
  // A chunk boundary can fall inside one UTF-8 sequence, and a response is
  // full of them; decoding chunk by chunk would corrupt the JSON that carries
  // the counters. The decoder holds the partial sequence until it completes.
  const decoder = new StringDecoder('utf8')
  /** Characters of the current, unterminated line. */
  let line = ''
  /** Set while discarding the remainder of an oversized line. */
  let dropping = false
  /** The `data:` fields of the frame being assembled. */
  let data: string[] = []

  const finishFrame = (): void => {
    const payload = data.join('\n')
    data = []
    if (payload === '' || payload === '[DONE]') return
    let event: unknown
    try { event = JSON.parse(payload) } catch { return }
    const found = usageCounters(event)
    if (found === undefined) return
    if (found.input !== undefined) usage.input = found.input
    if (found.output !== undefined) usage.output = found.output
  }

  stream.on('data', (chunk: Buffer) => {
    let text = decoder.write(chunk)
    while (text !== '') {
      const breakAt = text.indexOf('\n')
      if (breakAt === -1) {
        if (!dropping) {
          line += text
          // A frame that grew past the limit is unrecoverable; drop the line and
          // whatever this (now truncated) frame had accumulated.
          if (line.length > SSE_LINE_LIMIT) { dropping = true; line = ''; data = [] }
        }
        return
      }
      const piece = text.slice(0, breakAt)
      text = text.slice(breakAt + 1)
      if (dropping) { dropping = false; continue }
      // SSE frames are separated by a blank line; a lone `\r` never terminates
      // one here, so only the `\r` of a `\r\n` pair needs stripping.
      const complete = `${line}${piece}`.replace(/\r$/u, '')
      line = ''
      if (complete === '') { finishFrame(); continue }
      if (complete.startsWith('data:')) data.push(complete.slice(5).replace(/^ /u, ''))
    }
  })

  // The spec lets a stream end without the final blank line; take that last
  // frame rather than losing it. Registered first, so it settles before the
  // caller's own 'end' handler reads the counters back.
  stream.on('end', () => {
    if (dropping) return
    const tail = `${line}${decoder.end()}`.replace(/\r$/u, '')
    line = ''
    if (tail.startsWith('data:')) data.push(tail.slice(5).replace(/^ /u, ''))
    if (data.length > 0) finishFrame()
  })

  return () => ({ ...usage })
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
      // AStudio 3.8.5's own gateway request carries its desktop identity plus a
      // session id (observed on /model-gateway/v1/responses). The gateway
      // accepted requests without them, but sending them keeps the plugin
      // aligned with the official client for routing/risk control.
      //
      // pi-ai stamps the DSH session id on the incoming request as `session-id`
      // and in the body's `prompt_cache_key`; the official client sends the same
      // id in both places. Reuse the caller's id instead of minting a new one
      // per attempt, so retries and session affinity stay correlated.
      const clientType = studioClientType()
      const headerSessionId = req.headers['session-id']
      const sessionId = (Array.isArray(headerSessionId) ? headerSessionId[0] : headerSessionId)?.trim() || randomUUID()
      const response = await fetch(`${ASTUDIO_GATEWAY_URL}/responses`, {
        method: 'POST',
        headers: {
          accept: 'text/event-stream',
          'content-type': 'application/json',
          authorization: `Bearer ${credential}`,
          clientType,
          studioVersion: ASTUDIO_STUDIO_VERSION,
          clientVersion: ASTUDIO_CLIENT_VERSION,
          'session-id': sessionId,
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
      // Counted as the bytes pass through, reported once when the upstream is
      // done — on a clean end or on a mid-flight failure, whichever comes first.
      // A failure still spent tokens upstream, and the usage frame usually
      // arrives before the break, so dropping it would undercount the day.
      const reported = observeUsage(stream)
      let settled = false
      const settle = (): void => {
        if (settled) return
        settled = true
        options.onUsage?.(reported())
      }
      // `end` and `error` are the two ways Readable.fromWeb finishes for every
      // break that leaves a body to read at all — a cleaner failure (no headers)
      // throws from fetch itself and never reaches here. Both report, once.
      stream.on('end', settle)
      stream.on('error', (error: unknown) => {
        options.logger?.warn('dsh-connect-astudio: upstream stream failed mid-flight', error)
        settle()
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
