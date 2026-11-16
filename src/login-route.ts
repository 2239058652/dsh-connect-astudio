/**
 * Same-origin routes for the WeChat QR sign-in.
 *
 * The browser half asks for a ticket, polls it, and can drop the session. The
 * host does the three SSO calls and keeps the resulting session server-side, so
 * nothing session-shaped ever crosses back to the page.
 *
 * Three endpoints, all loopback-gated:
 *   `GET  …/qr/start`               → `{ ok, fd, image, expiresAtMs }`
 *   `GET  …/qr/poll?fd=&accountId=` → the scan state, minus the session
 *   `POST …/session/paste`          → adopts a pasted cookie pair
 *   `POST …/logout`                 → forget the stored session
 *
 * @module dsh-connect-astudio/login-route
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { loopbackHost, loopbackOrigin } from './loopback.ts'
import type { QrPollResult } from './account.ts'
import { parsePastedSession } from './account.ts'
import { ASTUDIO_LOGOUT_PATH, ASTUDIO_PASTE_PATH, ASTUDIO_QR_POLL_PATH, ASTUDIO_QR_START_PATH } from './status-paths.ts'
import type { AstudioQrStart } from './status-paths.ts'

/** What the route needs from the plugin. */
export interface AstudioLoginRouteOptions {
  start: () => Promise<AstudioQrStart | undefined>
  poll: (fd: string, accountId?: string) => Promise<QrPollResult>
  /** Adopt a pasted cookie pair; rejects with a message the page can show. */
  paste: (input: string) => Promise<{ accountId: string, nickname?: string }>
  logout: () => Promise<void>
}

function json(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) })
  res.end(payload)
}

/** A browser-supplied message must not echo token material back. */
function safeMessage(error: unknown): string {
  return (error instanceof Error ? error.message : String(error))
    .replace(/[A-Za-z0-9_-]{24,}/gu, '[redacted]')
    .slice(0, 300)
}

function loopbackRequest(req: IncomingMessage): boolean {
  return loopbackHost(req.headers.host) && loopbackOrigin(req.headers.origin)
}

/** The sign-in routes' handlers, extracted so tests can mount them bare. */
export function astudioLoginHandlers(deps: AstudioLoginRouteOptions): {
  start: (req: IncomingMessage, res: ServerResponse) => Promise<void>
  poll: (req: IncomingMessage, res: ServerResponse) => Promise<void>
  paste: (req: IncomingMessage, res: ServerResponse) => Promise<void>
  logout: (req: IncomingMessage, res: ServerResponse) => Promise<void>
} {
  const guard = (req: IncomingMessage, res: ServerResponse, method: string): boolean => {
    if (req.method !== method) {
      json(res, 405, { error: 'method not allowed' })
      return false
    }
    if (!loopbackRequest(req)) {
      json(res, 403, { error: 'request-not-trusted' })
      return false
    }
    return true
  }

  /** Cap the paste: a Cookie header from this console is under a kilobyte. */
  const readJsonBody = async (req: IncomingMessage): Promise<Record<string, unknown> | undefined> => {
    const chunks: Buffer[] = []
    let length = 0
    for await (const chunk of req) {
      const buffer = Buffer.from(chunk)
      length += buffer.length
      if (length > 8192) return undefined
      chunks.push(buffer)
    }
    try {
      const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      return typeof value === 'object' && value !== null && !Array.isArray(value)
        ? value as Record<string, unknown>
        : undefined
    } catch {
      return undefined
    }
  }

  return {
    async start(req, res) {
      if (!guard(req, res, 'GET')) return
      try {
        const ticket = await deps.start()
        if (ticket === undefined) {
          json(res, 502, { error: 'AStudio sign-in is unavailable right now' })
          return
        }
        json(res, 200, { ok: true, ...ticket })
      } catch (error: unknown) {
        json(res, 502, { error: safeMessage(error) })
      }
    },
    async paste(req, res) {
      if (!guard(req, res, 'POST')) return
      const body = await readJsonBody(req)
      if (body === undefined) {
        json(res, 400, { error: 'invalid body' })
        return
      }
      const cookie = typeof body.cookie === 'string' ? body.cookie : ''
      const pasted = parsePastedSession(cookie)
      if (pasted === undefined) {
        // Deliberately does not echo the input: it is a credential.
        json(res, 400, { error: 'cookie-missing-fields' })
        return
      }
      try {
        const result = await deps.paste(cookie)
        json(res, 200, {
          ok: true,
          accountId: result.accountId,
          ...result.nickname === undefined ? {} : { nickname: result.nickname },
        })
      } catch (error: unknown) {
        json(res, 502, { error: safeMessage(error) })
      }
    },
    async poll(req, res) {
      if (!guard(req, res, 'GET')) return
      const url = new URL(req.url ?? '/', 'http://localhost')
      const fd = (url.searchParams.get('fd') ?? '').trim()
      const accountId = (url.searchParams.get('accountId') ?? '').trim()
      if (fd === '') {
        json(res, 400, { error: 'fd required' })
        return
      }
      try {
        const result = await deps.poll(fd, accountId === '' ? undefined : accountId)
        if (result.status === 'authenticated') {
          json(res, 200, {
            status: 'authenticated',
            accountId: result.session.accountId,
            ...result.session.nickname === undefined ? {} : { nickname: result.session.nickname },
          })
          return
        }
        json(res, 200, result)
      } catch (error: unknown) {
        json(res, 502, { status: 'unavailable', error: safeMessage(error) })
      }
    },
    async logout(req, res) {
      if (!guard(req, res, 'POST')) return
      try {
        await deps.logout()
        json(res, 200, { ok: true })
      } catch (error: unknown) {
        json(res, 502, { error: safeMessage(error) })
      }
    },
  }
}

/** Mount the sign-in routes on an optional webServer context. */
export function registerAstudioLoginRoutes(ctx: Context, deps: AstudioLoginRouteOptions): void {
  const handlers = astudioLoginHandlers(deps)
  ctx.effect(() => {
    const disposers = [
      ctx.webServer.register({ kind: 'exact', path: ASTUDIO_QR_START_PATH, handler: handlers.start }),
      ctx.webServer.register({ kind: 'exact', path: ASTUDIO_QR_POLL_PATH, handler: handlers.poll }),
      ctx.webServer.register({ kind: 'exact', path: ASTUDIO_PASTE_PATH, handler: handlers.paste }),
      ctx.webServer.register({ kind: 'exact', path: ASTUDIO_LOGOUT_PATH, handler: handlers.logout }),
    ]
    return () => { for (const dispose of disposers) dispose() }
  }, 'dsh-connect-astudio: Sign-in routes')
}
