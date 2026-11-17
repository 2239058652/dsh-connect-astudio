/** DSH provider registration for AStudio (讯飞) models — WeChat QR sign-in, no desktop app. */
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-settings'
import { AstudioCatalog } from './catalog.ts'
import { createAstudioAdapter, ASTUDIO_PROVIDER } from './adapter.ts'
import { ASTUDIO_ENTRY_ID } from './entry-id.ts'
import { createAstudioShim } from './shim.ts'
import { readAstudioSession, writeAstudioSession } from './session.ts'
import type { StoredAstudioSession } from './session.ts'
import {
  AstudioSessionRejected,
  claimDailyReward,
  fetchCatalog,
  fetchDailyPlan,
  fetchModelBearerToken,
  fetchPoints,
  jwtExpiresAt,
  parsePastedSession,
  pollQr,
  sessionFromPasted,
  startQr,
} from './account.ts'
import { registerAstudioStatusRoute } from './web-status.ts'
import { registerAstudioLoginRoutes } from './login-route.ts'
import type { AstudioWebPoints } from './status-paths.ts'
import type { AstudioClaimResult } from './account.ts'
import { ASTUDIO_CLAIM_PATH } from './status-paths.ts'
import { loopbackHost, loopbackOrigin } from './loopback.ts'
import { addUsage, readUsage, rollDay, writeUsage } from './usage.ts'
import type { UsageRecord } from './usage.ts'
import { claimedToday, readRewardState, rewardDay, writeRewardState } from './reward.ts'
import type { RewardState } from './reward.ts'

export const name = 'llm-astudio'
export const inject = ['llm']

/**
 * Runtime config schema. cordis resolves a loader entry's config through this
 * schema before calling `apply`.
 */
export const Config = Schema.object({
  disabledModels: Schema.array(Schema.string())
    .description('Model ids to hide from DSH')
    .default([])
    .volatile(),
})

/** One config field: a plain value, or a reference the loader commits into. */
type Field<T> = T | { get(): T } | undefined

/** Config as seen inside {@link apply}. */
export interface ConfigShape {
  disabledModels?: Field<string[]>
}

/**
 * Read a config field whether the loader handed us the plain value or the
 * volatile reference DSH 0.2.x commits edits into.
 */
function readField<T>(value: Field<T>): T | undefined {
  if (value === undefined) return undefined
  const reference = value as { get?: unknown }
  return typeof reference.get === 'function' ? (value as { get(): T }).get() : value as T
}

/** Minimum gap between two forced refreshes; each one costs an upstream call. */
const REFRESH_THROTTLE_MS = 5_000

/** How long a points reading stays fresh for the card's polling. */
const POINTS_TTL_MS = 30_000

/** How long the daily-plan reading stays fresh. */
const DAILY_TTL_MS = 10 * 60_000

/**
 * A token this close to expiry is treated as expired: the gateway would reject
 * it mid-conversation otherwise.
 */
const TOKEN_SKEW_MS = 5 * 60_000

/**
 * Milliseconds until the next Beijing midnight.
 *
 * AStudio settles the daily reward at its own day boundary, so the automatic
 * run is pinned to that instant rather than to a fixed local hour — the plugin
 * behaves the same on a machine set to any timezone.
 */
function msUntilNextLedgerDay(now = Date.now()): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(now))
  const get = (type: string): number => Number(parts.find(part => part.type === type)?.value ?? 0)
  // Rebuild "now" as if it were wall-clock Beijing time, then ask for the gap to
  // the next midnight in that frame.
  const asBeijingWallClock = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'))
  const elapsedSinceMidnight = asBeijingWallClock - Date.UTC(get('year'), get('month') - 1, get('day'))
  const dayMs = 24 * 60 * 60 * 1000
  // A small lead (30s past midnight) keeps a slightly slow clock from landing on
  // the previous day and latching the day off on a no-op read.
  return Math.max(1_000, dayMs - elapsedSinceMidnight + 30_000)
}

export function apply(ctx: Context, config: ConfigShape = {}): void {
  const disabledModels = (): readonly string[] => {
    const value = readField(config.disabledModels)
    if (!Array.isArray(value)) return []
    return value.filter((id): id is string => typeof id === 'string' && id !== '')
  }

  const catalog = new AstudioCatalog()
  catalog.setBlocked(disabledModels())

  /** The stored session, loaded from disk on first use. */
  let session: StoredAstudioSession | undefined
  let sessionLoaded = false
  let lastRefresh = 0
  let reapply: (() => Promise<void>) | undefined
  /**
   * Rebuild the provider's model snapshot.
   *
   * The adapter only exists once the shim is listening, but the model switch is
   * reachable from the page from the first render, well before that. A switch
   * landing in that window needs no replay: it filters the catalog, and the
   * adapter built afterwards reads that catalog, so its first snapshot already
   * reflects the change.
   */
  let invalidateAdapter: (() => void) | undefined
  let closed = false

  let pointsReading: AstudioWebPoints | undefined
  let pointsAt = 0
  let usage: UsageRecord | undefined
  let usageLoaded = false
  let dailyPlan: { enabled: boolean; points: number } | undefined
  let dailyAt = 0
  let rewardState: RewardState | undefined
  let rewardLoaded = false

  const currentSession = async (): Promise<StoredAstudioSession | undefined> => {
    if (!sessionLoaded) {
      sessionLoaded = true
      session = await readAstudioSession()
    }
    return session
  }

  /** Persist a sign-in; `false` means this process only. */
  const persist = (value: StoredAstudioSession | undefined): Promise<boolean> => writeAstudioSession(value)

  /**
   * The inference JWT, refreshed when it is missing or about to expire.
   *
   * The token lives months, so this normally reads the stored one; a rejected
   * or expired token is re-minted from the same web session and written back.
   */
  const currentModelToken = async (stored?: StoredAstudioSession): Promise<string> => {
    const active = stored ?? await currentSession()
    if (active === undefined) throw new AstudioSessionRejected('AStudio is not signed in')
    const freshest = active.modelTokenExpiresAt === undefined
      || active.modelTokenExpiresAt - Date.now() > TOKEN_SKEW_MS
    if (active.modelBearerToken !== undefined && freshest) return active.modelBearerToken
    const token = await fetchModelBearerToken(active)
    const expiresAt = jwtExpiresAt(token)
    const next: StoredAstudioSession = {
      ...active,
      modelBearerToken: token,
      ...expiresAt === undefined ? {} : { modelTokenExpiresAt: expiresAt },
    }
    session = next
    sessionLoaded = true
    await persist(next)
    return token
  }

  /** Add one completed request's token counts to today's record. */
  const noteUsage = async (input: number, output: number): Promise<void> => {
    if (!usageLoaded) {
      usageLoaded = true
      usage = await readUsage()
    }
    const next = addUsage(rollDay(usage), { input, output })
    usage = next
    void writeUsage(next)
  }

  /** The account's daily-login reward, memoized. */
  const currentDaily = async (): Promise<{ enabled: boolean; points: number } | undefined> => {
    const stored = await currentSession()
    if (stored === undefined) return undefined
    if (dailyPlan !== undefined && Date.now() - dailyAt < DAILY_TTL_MS) return dailyPlan
    const plan = await fetchDailyPlan(stored).catch(() => undefined)
    if (plan === undefined) return dailyPlan
    dailyPlan = plan
    dailyAt = Date.now()
    return plan
  }

  /**
   * The account's point pools, memoized for {@link POINTS_TTL_MS}.
   *
   * `force` is the card's refresh button: it goes to the upstream ledger even
   * when a reading is still fresh.
   */
  const currentPoints = async (force: boolean): Promise<AstudioWebPoints | undefined> => {
    const stored = await currentSession()
    if (stored === undefined) return undefined
    if (!force && pointsReading !== undefined && Date.now() - pointsAt < POINTS_TTL_MS) return pointsReading
    const reading = await fetchPoints(stored)
    pointsReading = reading
    pointsAt = Date.now()
    return reading
  }

  /** Today's counters, rolled over when the Beijing day changed. */
  const currentUsage = async (): Promise<UsageRecord | undefined> => {
    if (!usageLoaded) {
      usageLoaded = true
      usage = await readUsage()
    }
    return usage === undefined ? undefined : rollDay(usage)
  }

  /** The stored reward record, loaded on first use. */
  const currentReward = async (): Promise<RewardState | undefined> => {
    if (!rewardLoaded) {
      rewardLoaded = true
      rewardState = await readRewardState()
    }
    return rewardState
  }

  /**
   * Collect today's reward once.
   *
   * The upstream settles a single reward per calendar day, and an empty popup
   * list after `init-app` means exactly that: either this plugin already took
   * it, or the user collected it from the desktop client first. Both cases are
   * "done for today", so the day is recorded whenever the attempt completes —
   * otherwise the scheduler would spend two upstream calls an hour until
   * midnight re-confirming something that cannot change.
   */
  const claimToday = async (): Promise<AstudioClaimResult | undefined> => {
    const stored = await currentSession()
    if (stored === undefined) return undefined
    if (claimedToday(await currentReward())) return undefined
    const result = await claimDailyReward(stored)
    pointsReading = result.points
    pointsAt = Date.now()
    const next: RewardState = {
      day: rewardDay(),
      claimedAt: new Date().toISOString(),
      ...result.gained > 0 ? { gained: result.gained } : {},
    }
    rewardState = next
    rewardLoaded = true
    await writeRewardState(next)
    return result
  }

  // Automatic collection: one attempt shortly after startup, then at the first
  // minute of each subsequent Beijing day. A day already recorded is skipped
  // without touching the network, and a failing attempt retries hourly rather
  // than latching anything off.
  let rewardTimer: ReturnType<typeof setTimeout> | undefined
  const REWARD_RETRY_MS = 60 * 60 * 1000
  const scheduleReward = (delayMs: number): void => {
    if (closed) return
    rewardTimer = setTimeout(() => {
      void (async () => {
        let retryIn = REWARD_RETRY_MS
        try {
          const result = await claimToday()
          if (result?.claimed === true) {
            ctx.logger.info(`dsh-connect-astudio: daily reward collected (+${result.gained})`)
            retryIn = msUntilNextLedgerDay()
          } else if (result === undefined && claimedToday(rewardState)) {
            retryIn = msUntilNextLedgerDay()
          }
        } catch (error) {
          ctx.logger.warn('dsh-connect-astudio: daily reward attempt failed; will retry', error)
        }
        if (!closed) scheduleReward(retryIn)
      })()
    }, Math.max(1_000, delayMs))
    // Node keeps a pending timer alive; the plugin's lifetime is the host's, so
    // the timer must not hold the process open by itself.
    rewardTimer.unref?.()
  }

  const shim = createAstudioShim({
    catalog,
    logger: ctx.logger,
    credential: async () => currentModelToken(),
    onUsage: usage_ => { void noteUsage(usage_.input ?? 0, usage_.output ?? 0) },
  })

  // The settings namespace in DSH 0.2.x is the loader entry id, not the
  // provider route, and the card keys on it. `entry` is not part of the public
  // Fiber type, but it is the identity the loader stamps on the running fiber.
  const entryId = (ctx.fiber as unknown as { entry?: { options?: { id?: string } } })
    ?.entry?.options?.id
  const settingsNs = entryId ?? ASTUDIO_ENTRY_ID

  ctx.inject(['webServer'], webCtx => registerAstudioStatusRoute(webCtx, {
    credential: async () => currentSession(),
    points: force => currentPoints(force),
    modelCount: () => catalog.count(),
    daily: () => currentDaily(),
    usage: () => currentUsage(),
    reward: () => currentReward(),
    // Read the catalog, not the config field: a switch updates the catalog
    // as soon as the write lands, while the volatile config reference only
    // catches up on the loader's next commit.
    blockedModels: () => [...catalog.blockedIds()],
    models: () => catalog.publicModels(),
    knownModel: id => catalog.entry(id) !== undefined,
    // The switch writes the same volatile field the row page edits, so both
    // surfaces read one list and a restart keeps the choice.
    switchModel: async (id, disabled) => {
      const next = new Set(catalog.blockedIds())
      if (disabled) next.add(id)
      else next.delete(id)
      const ids = [...next]
      const service = ctx.get('settings') as
        | { update?: (ns: string, patch: Record<string, unknown>) => Promise<void> }
        | undefined
      if (service?.update === undefined) throw new Error('the settings service is unavailable')
      // Persist first: a rejected write must leave the served list untouched, or
      // the picker would lose a model the profile still says to show.
      await service.update(settingsNs, { disabledModels: ids })
      catalog.setBlocked(ids)
      invalidateAdapter?.()
      return ids
    },
    refresh: async () => {
      const now = Date.now()
      if (now - lastRefresh < REFRESH_THROTTLE_MS) return
      lastRefresh = now
      pointsAt = 0
      await reapply?.()
    },
  }))

  // The QR flow: the host mints the ticket, polls it, and stores whatever comes
  // back. The page only ever learns "scanned", "pick an account", or "done".
  ctx.inject(['webServer'], webCtx => registerAstudioLoginRoutes(webCtx, {
    start: async () => startQr(),
    poll: async (fd, accountId) => {
      const result = await pollQr(fd, accountId)
      if (result.status === 'authenticated') {
        session = result.session
        sessionLoaded = true
        pointsAt = 0
        await persist(result.session)
        // Refresh the catalog here as well: the sign-in can land before the
        // provider chain finished starting, and an empty list would read as a
        // broken sign-in.
        try {
          catalog.accept(await fetchCatalog(await currentModelToken(result.session)))
        } catch {
          // The token was just minted; a catalog read failing on top of that is
          // transient, so `reapply` below gets another chance.
        }
        void reapply?.()
      }
      return result
    },
    logout: async () => {
      session = undefined
      sessionLoaded = true
      pointsReading = undefined
      pointsAt = 0
      dailyPlan = undefined
      await persist(undefined)
      catalog.clear()
      void reapply?.()
    },
    // Phone-code sign-in happens in a browser the plugin cannot drive, so the
    // user pastes the cookie pair instead. The token call inside is what proves
    // the pair works.
    paste: async (cookie: string) => {
      const pasted = parsePastedSession(cookie)
      if (pasted === undefined) throw new Error('cookie-missing-fields')
      const adopted = await sessionFromPasted(pasted)
      session = adopted
      sessionLoaded = true
      pointsAt = 0
      dailyAt = 0
      await persist(adopted)
      try {
        catalog.accept(await fetchCatalog(adopted.modelBearerToken ?? await currentModelToken(adopted)))
      } catch {
        // A catalog read failing right after a successful token mint is
        // transient; `reapply` below gets another chance.
      }
      void reapply?.()
      return {
        accountId: adopted.accountId,
        ...adopted.nickname === undefined ? {} : { nickname: adopted.nickname },
      }
    },
  }))

  // Daily-login points. The claim is a write on the account (the desktop app's
  // own startup call), so it stays behind an explicit button press and a
  // loopback check rather than running on a timer.
  ctx.inject(['webServer'], webCtx => {
    webCtx.effect(() => {
      const send = (res: import('node:http').ServerResponse, status: number, body: unknown): void => {
        const payload = JSON.stringify(body)
        res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) })
        res.end(payload)
      }
      const dispose = webCtx.webServer.register({
        kind: 'exact',
        path: ASTUDIO_CLAIM_PATH,
        handler: async (req, res) => {
          if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' })
          if (!loopbackHost(req.headers.host) || !loopbackOrigin(req.headers.origin)) {
            return send(res, 403, { error: 'request-not-trusted' })
          }
          const stored = await currentSession()
          if (stored === undefined) return send(res, 401, { error: 'signed out' })
          try {
            if (claimedToday(await currentReward())) {
              // Already done today: answer success without touching upstream, so
              // the button reflects the record rather than hammering the API.
              pointsReading = await currentPoints(true).catch(() => pointsReading)
              return send(res, 200, { ok: true, claimed: false, gained: 0, alreadyClaimedToday: true })
            }
            const result = await claimToday()
            if (result === undefined) return send(res, 401, { error: 'signed out' })
            send(res, 200, { ok: true, ...result })
          } catch (error) {
            if (error instanceof AstudioSessionRejected) {
              session = undefined
              sessionLoaded = true
              catalog.clear()
              send(res, 401, { error: 'AStudio session expired' })
              return
            }
            send(res, 502, { error: error instanceof Error ? error.message : String(error) })
          }
        },
      })
      return () => { dispose() }
    }, 'dsh-connect-astudio: Daily reward route')
  })

  // DSH 0.2.x builds the configuration page from the Config schema; this plugin
  // ships its own page, so it turns the automatic one off.
  const ownerFiber = ctx.fiber
  ctx.inject(['settings'], settingsCtx => {
    settingsCtx.effect(() => settingsCtx.settings.configure({ auto: false }, ownerFiber))
  })

  // A volatile write is committed before this event fires, so reading the
  // fields again is all that is needed.
  ctx.effect(() => ctx.on(
    'loader/volatile-update' as never,
    ((paths: readonly (readonly string[])[]) => {
      if (paths.length === 0) return
      catalog.setBlocked(disabledModels())
      invalidateAdapter?.()
    }) as never,
  ))

  ctx.effect(() => () => {
    closed = true
    if (rewardTimer !== undefined) clearTimeout(rewardTimer)
    void shim.close()
  })

  // The automatic daily collection: one attempt a few seconds after the host is
  // up (so a session restored from disk collects immediately), then once per
  // Beijing day.
  scheduleReward(15_000)

  void shim.ready.then(async () => {
    if (closed) return
    const astudio = createAstudioAdapter(catalog, shim, {
      // Resolved per request: a headless profile mounts neither service, and
      // even a browser profile may load them after this plugin starts.
      attachments: () => ctx.get('attachments'),
      processPathFromHostPath: hostPath => ctx.get('fs')?.processPathFromHostPath(hostPath),
    })
    invalidateAdapter = () => { astudio.invalidate() }
    const releaseAdapter = ctx.llm.registerAdapter([ASTUDIO_PROVIDER], astudio.adapter)
    const releaseDirectory = ctx.llm.registerConfigurableProviders([{
      provider: ASTUDIO_PROVIDER,
      displayName: 'AStudio',
      settingsNs,
      settingsPath: [],
      declared: false,
    }])
    ctx.effect(() => () => { releaseAdapter(); releaseDirectory() })

    reapply = async () => {
      if (closed) return
      try {
        const stored = await currentSession()
        if (stored === undefined) {
          catalog.clear()
          astudio.invalidate()
          ctx.logger.warn('dsh-connect-astudio: no AStudio sign-in; offering no models until one is provided')
          return
        }
        const token = await currentModelToken(stored)
        catalog.accept(await fetchCatalog(token))
        astudio.invalidate()
      } catch (error) {
        if (error instanceof AstudioSessionRejected) {
          // A refused session is dropped from memory so the card offers the QR
          // form again. The file stays until the next sign-in overwrites it —
          // deleting a user credential is not this path's job.
          session = undefined
          sessionLoaded = true
          catalog.clear()
          astudio.invalidate()
          ctx.logger.warn('dsh-connect-astudio: AStudio refused the session; sign in again to restore models')
          return
        }
        // The upstream answered but was unusable. Keep whatever the provider
        // already exposes rather than emptying it over one bad response.
        ctx.logger.warn('dsh-connect-astudio: keeping the previous model list; unable to read the AStudio catalog', error)
      }
    }
    await reapply()
  }).catch(error => ctx.logger.error('dsh-connect-astudio: failed to start loopback gateway', error))
}

export { createAstudioAdapter, ASTUDIO_PROVIDER, type AstudioAdapter } from './adapter.ts'
export { createAstudioShim, observeUsage, type AstudioShim, type AstudioShimOptions } from './shim.ts'
export { AstudioCatalog } from './catalog.ts'
export type { AstudioModel } from './account.ts'
export {
  ASTUDIO_ACCOUNT_BASE,
  ASTUDIO_BACKEND_ORIGIN,
  ASTUDIO_CATALOG_URL,
  ASTUDIO_GATEWAY_URL,
  ASTUDIO_SSO_BASE,
  AstudioSessionRejected,
  fetchModelBearerToken,
  jwtExpiresAt,
  parseCatalog,
  parsePastedSession,
  sessionFromPasted,
  type AstudioPastedSession,
} from './account.ts'
export { loopbackHost, loopbackOrigin } from './loopback.ts'
export {
  ASTUDIO_STATE_DIR_ENV,
  astudioSessionPath,
  readAstudioSession,
  writeAstudioSession,
  type StoredAstudioSession,
} from './session.ts'
export {
  ASTUDIO_CLAIM_PATH,
  ASTUDIO_LOGOUT_PATH,
  ASTUDIO_PASTE_PATH,
  ASTUDIO_QR_POLL_PATH,
  ASTUDIO_QR_START_PATH,
  ASTUDIO_STATUS_PATH,
  ASTUDIO_SWITCH_PATH,
  type AstudioQrPoll,
  type AstudioQrStart,
  type AstudioWebModel,
  type AstudioWebPoints,
  type AstudioWebStatus,
} from './status-paths.ts'
export { astudioLoginHandlers, registerAstudioLoginRoutes, type AstudioLoginRouteOptions } from './login-route.ts'
export { astudioStatusHandler, astudioSwitchHandler, astudioWebStatus, registerAstudioStatusRoute, type AstudioStatusRouteOptions } from './web-status.ts'
export { ASTUDIO_ENTRY_ID, ASTUDIO_PACKAGE } from './entry-id.ts'



