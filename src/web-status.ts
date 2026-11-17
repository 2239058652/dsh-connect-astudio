/**
 * Same-origin status route for the AStudio plugin card: sign-in state, the
 * account's two point pools, and the model list.
 *
 * The route answers loopback browser requests only and never carries session or
 * key material — both stay on the host side of the gateway.
 *
 * @module dsh-connect-astudio/web-status
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import { loopbackHost, loopbackOrigin } from './loopback.ts'
import type { StoredAstudioSession } from './session.ts'
import { ASTUDIO_STATUS_PATH, ASTUDIO_SWITCH_PATH } from './status-paths.ts'
import type { AstudioWebModel, AstudioWebPoints, AstudioWebStatus } from './status-paths.ts'

export { ASTUDIO_STATUS_PATH } from './status-paths.ts'
export type { AstudioWebStatus } from './status-paths.ts'

/** Constructor dependencies. */
export interface AstudioStatusRouteOptions {
  /** Current sign-in state; `undefined` means signed out. */
  credential: () => Promise<StoredAstudioSession | undefined>
  /** Live points reading, or `undefined` when there is nothing to show. */
  points: (force: boolean) => Promise<AstudioWebPoints | undefined>
  /** How many models the plugin currently serves. */
  modelCount: () => number
  /** Every model the account can reach, for the card's table. */
  models?: () => AstudioWebModel[]
  /** Ids the user switched off. */
  blockedModels?: () => readonly string[]
  /**
   * Turn one model on or off and answer the resulting disabled list.
   *
   * The bundle page has no settings form of its own in DSH 0.2.x, so the switch
   * lives behind this route instead; omitting it hides the switches.
   */
  switchModel?: (id: string, disabled: boolean) => Promise<readonly string[]>
  /** Every model id the account lists, for validating a switch request. */
  knownModel?: (id: string) => boolean
  /** Re-pull the catalog and drop the memoized points reading. */
  refresh?: () => Promise<void>
  /** The account's daily-login reward, when its plan has one. */
  daily?: () => Promise<{ enabled: boolean; points: number } | undefined>
  /** Today's traffic counters through this plugin, when it has any. */
  usage?: () => Promise<{ calls: number, inputTokens: number, outputTokens: number } | undefined>
  /** The day the daily reward was last collected, for the card's claim state. */
  reward?: () => Promise<{ day: string, claimedAt?: string, gained?: number } | undefined>
}

function json(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) })
  res.end(payload)
}

/** Strip anything session-shaped before a message crosses to the browser. */
function safeMessage(error: unknown): string {
  return (error instanceof Error ? error.message : String(error))
    .replace(/[A-Za-z0-9_-]{24,}/gu, '[redacted]')
    .slice(0, 500)
}

function loopbackRequest(req: IncomingMessage): boolean {
  return loopbackHost(req.headers.host) && loopbackOrigin(req.headers.origin)
}

/** Assemble the card's status document. */
export async function astudioWebStatus(deps: AstudioStatusRouteOptions, force = false): Promise<AstudioWebStatus> {
  if (force) await deps.refresh?.()
  let session: StoredAstudioSession | undefined
  try {
    session = await deps.credential()
  } catch {
    return { status: 'signed-out' }
  }
  if (session === undefined) return { status: 'signed-out' }
  const daily = deps.daily === undefined ? undefined : await deps.daily().catch(() => undefined)
  const reward = deps.reward === undefined ? undefined : await deps.reward().catch(() => undefined)
  const blocked = deps.blockedModels?.() ?? []
  const models = deps.models?.()
  const status: AstudioWebStatus = {
    status: 'signed-in',
    account: session.accountId,
    modelCount: deps.modelCount(),
    ...session.nickname === undefined ? {} : { nickname: session.nickname },
    ...models === undefined || models.length === 0
      ? {}
      : { models: models.map(model => ({ ...model, disabled: blocked.includes(model.id) })) },
    ...blocked.length === 0 ? {} : { blockedModels: [...blocked] },
    ...daily === undefined ? {} : { daily },
    ...reward === undefined ? {} : { reward },
  }
  try {
    const points = await deps.points(force)
    if (points === undefined) return status
    return {
      ...status,
      points: {
        general: points.general,
        spark: points.spark,
        ...points.updatedAt === undefined ? {} : { updatedAt: points.updatedAt },
        ...points.expiresAt === undefined ? {} : { expiresAt: points.expiresAt },
      },
      ...deps.usage === undefined
        ? {}
        : { todayUsage: await deps.usage().catch(() => undefined) },
    }
  } catch (error: unknown) {
    return { ...status, pointsError: safeMessage(error) }
  }
}

/** The status route's request handler, extracted so tests can mount it bare. */
export function astudioStatusHandler(
  deps: AstudioStatusRouteOptions,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req, res) => {
    if (req.method !== 'GET') {
      json(res, 405, { error: 'method not allowed' })
      return
    }
    if (!loopbackRequest(req)) {
      json(res, 403, { error: 'request-not-trusted' })
      return
    }
    const url = new URL(req.url ?? '/', 'http://localhost')
    try {
      json(res, 200, await astudioWebStatus(deps, url.searchParams.get('refresh') === '1'))
    } catch (error: unknown) {
      json(res, 500, { error: safeMessage(error) })
    }
  }
}

/** Mount the GET status route on an optional webServer context. */
export function registerAstudioStatusRoute(ctx: Context, deps: AstudioStatusRouteOptions): void {
  ctx.effect(() => {
    const dispose = ctx.webServer.register({
      kind: 'exact',
      path: ASTUDIO_STATUS_PATH,
      handler: astudioStatusHandler(deps),
    })
    return () => { dispose() }
  }, 'dsh-connect-astudio: Web status route')
  ctx.effect(() => {
    const dispose = ctx.webServer.register({
      kind: 'exact',
      path: ASTUDIO_SWITCH_PATH,
      handler: astudioSwitchHandler(deps),
    })
    return () => { dispose() }
  }, 'dsh-connect-astudio: Model switch route')
}

/** Cap the switch body: `{ id, disabled }` is under a hundred bytes. */
const SWITCH_BODY_LIMIT = 4096

async function readSwitchBody(req: IncomingMessage): Promise<Record<string, unknown> | undefined> {
  const chunks: Buffer[] = []
  let length = 0
  for await (const chunk of req) {
    const buffer = Buffer.from(chunk)
    length += buffer.length
    if (length > SWITCH_BODY_LIMIT) return undefined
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

/**
 * The model switch's request handler.
 *
 * A switch is a settings write, not an upstream call: it only changes which
 * rows the provider exposes, so it costs no points and needs no session refresh.
 */
export function astudioSwitchHandler(
  deps: AstudioStatusRouteOptions,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req, res) => {
    if (req.method !== 'POST') {
      json(res, 405, { ok: false, error: 'method not allowed' })
      return
    }
    if (!loopbackRequest(req)) {
      json(res, 403, { ok: false, error: 'request-not-trusted' })
      return
    }
    if (deps.switchModel === undefined) {
      json(res, 501, { ok: false, error: 'switching is unavailable in this composition' })
      return
    }
    const body = await readSwitchBody(req)
    if (body === undefined) {
      json(res, 400, { ok: false, error: 'invalid body' })
      return
    }
    const id = typeof body.id === 'string' ? body.id.trim() : ''
    if (id === '') {
      json(res, 400, { ok: false, error: 'id required' })
      return
    }
    // Only a model the account actually lists may be switched: storing an
    // unknown id would keep hiding nothing forever and never self-correct.
    if (deps.knownModel !== undefined && !deps.knownModel(id)) {
      json(res, 404, { ok: false, error: `unknown model: ${id}` })
      return
    }
    try {
      const blocked = await deps.switchModel(id, body.disabled === true)
      json(res, 200, { ok: true, blocked: [...blocked] })
    } catch (error: unknown) {
      json(res, 500, { ok: false, error: safeMessage(error) })
    }
  }
}





