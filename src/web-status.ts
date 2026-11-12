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
import { ASTUDIO_STATUS_PATH } from './status-paths.ts'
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
}





