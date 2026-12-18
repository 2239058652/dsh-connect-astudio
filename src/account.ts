/**
 * AStudio's account API and its inference gateway.
 *
 * Two credential layers, both issued from the same web session:
 *
 * - `ssoSessionId` + `account_id` — the pair the account API speaks: points,
 *   plan, the daily reward, and the model catalog. Also what the WeChat QR flow
 *   produces.
 * - `modelBearerToken` — a JWT minted by `POST auth/bearer-token`. It is the
 *   desktop app's `experimental_bearer_token` and the only thing the inference
 *   gateway accepts.
 *
 * Inference goes to `…/model-gateway/v1/responses` (OpenAI's Responses API).
 * That path is not the `maas-api` one the per-model `api_key` rows point at:
 * those rows describe a different product surface and their keys are refused by
 * the gateway's model group, so nothing here uses them.
 *
 * @module dsh-connect-astudio/account
 */

import { randomBytes } from 'node:crypto'
import type { StoredAstudioSession } from './session.ts'
import type { AstudioQrStart, AstudioWebAccount, AstudioWebPoints } from './status-paths.ts'

/** Account API root. */
export const ASTUDIO_ACCOUNT_BASE = 'https://agent.xfyun.cn/xingchen-studio/'

/** SSO root that serves the WeChat QR flow. */
export const ASTUDIO_SSO_BASE = 'https://sso.xfyun.cn/'

/**
 * Origin of the desktop backend: model catalog and inference gateway.
 *
 * AStudio 3.8.5 moved the `astronCodeApiUrl` here; the old
 * `astronstudio-api-volces-prod.xf-yun.com` survives only as the app's legacy
 * migration constant and already answers slowly (multi-second DNS).
 */
export const ASTUDIO_BACKEND_ORIGIN = 'https://astudio-api.xf-yun.com'

/** The model catalog the desktop app reads. */
export const ASTUDIO_CATALOG_URL = `${ASTUDIO_BACKEND_ORIGIN}/api/v1/model-manager/models`

/** The inference gateway. */
export const ASTUDIO_GATEWAY_URL = `${ASTUDIO_BACKEND_ORIGIN}/model-gateway/v1`

/** The console origin, used for the referer the account API expects. */
const CONSOLE_ORIGIN = 'https://agent.xfyun.cn'

/** Per-call ceiling; every account call here is a small JSON request. */
const DEFAULT_TIMEOUT_MS = 15_000

/** `code` value for "this session is no longer accepted". */
const CODE_SESSION_INVALID = 80000

/** Upstream code for "nobody has scanned yet". */
const CODE_PENDING = -1

/** A QR is a few tens of kilobytes; refuse anything wildly larger. */
const MAX_IMAGE_BYTES = 512 * 1024

/** Ticket shape, as AStudio's own bundle defines it. */
const FD_PATTERN = /^[A-Za-z0-9]{8}$/u

/**
 * Characters the ticket is drawn from — not base64: the alphabet drops the
 * visually ambiguous `I`, `l`, `0`, `1`, `o`, `O`.
 */
const FD_ALPHABET = 'ABCDEFGHJKMNPQRSTWXYZabcdefhijkmnprstwxyz2345678'

/** One model the gateway serves. */
export interface AstudioModel {
  /** Wire slug, e.g. `xopdsv4flash0731in`. */
  id: string
  /** The catalog's display name, e.g. `DeepSeek-V4-Flash`. */
  name: string
  /** Context window in tokens, when the catalog states one. */
  contextWindow?: number
  /** Output ceiling in tokens, when the catalog states one. */
  maxTokens?: number
  /** Reasoning efforts the model accepts (`none`, `low`, `high`, `max`). */
  reasoningEfforts?: readonly string[]
  /** The effort the app uses when none is chosen. */
  defaultReasoningEffort?: string
  /** Whether the model accepts images. */
  supportsImages?: boolean
}

/** A session the account API refused. */
export class AstudioSessionRejected extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AstudioSessionRejected'
  }
}

/** A refusal carried by an account envelope, if any. */
function envelopeCode(value: unknown): number | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const code = (value as Record<string, unknown>).code
  const parsed = typeof code === 'number' ? code : typeof code === 'string' ? Number(code) : Number.NaN
  return Number.isFinite(parsed) ? parsed : undefined
}

function envelopeData(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  return (value as Record<string, unknown>).data
}

/** A non-blank trimmed string, or undefined. */
function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

/** A positive number, or undefined. */
function positive(value: unknown): number | undefined {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
}

/** The cookie string the account API takes, in AStudio's own spelling. */
export function accountCookie(session: Pick<StoredAstudioSession, 'ssoSessionId' | 'accountId'>): string {
  return [
    `ssoSessionId=${session.ssoSessionId}`,
    `sso_sessionid=${session.ssoSessionId}`,
    `account_id=${session.accountId}`,
    `token=${session.ssoSessionId}`,
  ].join('; ')
}

/**
 * Headers for an account call.
 *
 * Both the cookie and the console's pseudo-cookie `authorization` header are
 * sent: the live endpoints accept either, and sending both is what the console
 * itself does once it has a session.
 */
export function accountHeaders(
  session: Pick<StoredAstudioSession, 'ssoSessionId' | 'accountId'>,
): Record<string, string> {
  const clientType = studioClientType()
  return {
    accept: 'application/json, text/plain, */*',
    authorization: `ssoSessionId=${session.ssoSessionId}; account_id=${session.accountId}`,
    cookie: accountCookie(session),
    // AStudio 3.8.5 sends its desktop identity on account calls too (observed
    // on points/balance, membership/* and client-popups/pending): clientType 21
    // on Windows, the app version for both version headers.
    clientType,
    studioVersion: ASTUDIO_STUDIO_VERSION,
    clientVersion: ASTUDIO_CLIENT_VERSION,
    'x-client-type': clientType,
  }
}

/**
 * AStudio desktop client version the account API must be told.
 *
 * AStudio 3.8.5 derives this from the app's own package version
 * (`version.split('-')[0]`), and sends it as `studioVersion` / `clientVersion`
 * on every iFlytek-domain request. Keep it in step with the installed client.
 */
export const ASTUDIO_STUDIO_VERSION = '3.8.5'

/** Companion version header the app sends on every iFlytek domain. */
export const ASTUDIO_CLIENT_VERSION = '3.8.5'

/** `clientType` the account API expects per platform: Windows 21, macOS 22. */
export function studioClientType(): string {
  return process.platform === 'win32' ? '21' : '22'
}

/**
 * Headers the desktop client sends on account calls.
 *
 * The daily-reward endpoints read these *by name* (`clientType`,
 * `studioVersion`, `clientVersion` — camelCase, unlike the web console's
 * lowercase `clienttype`), and `init-app` silently answers HTTP 200 without the
 * headers while doing nothing, so they are not optional.
 */
export function studioHeaders(session: StoredAstudioSession): Record<string, string> {
  const clientType = studioClientType()
  return {
    accept: 'application/json, text/plain, */*',
    cookie: accountCookie(session),
    ui: session.accountId,
    clientType,
    studioVersion: ASTUDIO_STUDIO_VERSION,
    clientVersion: ASTUDIO_CLIENT_VERSION,
    'x-client-type': clientType,
    referer: `${CONSOLE_ORIGIN}/`,
  }
}

/** Read one JSON answer, mapping transport failures onto `undefined`. */
export async function readJson(
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<unknown | undefined> {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
    if (!response.ok) return undefined
    return await response.json()
  } catch {
    return undefined
  }
}

/** The `exp` claim of a JWT, in epoch ms, or undefined when unreadable. */
export function jwtExpiresAt(token: string): number | undefined {
  const payload = token.split('.')[1]
  if (payload === undefined) return undefined
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>
    const exp = Number(decoded.exp)
    return Number.isFinite(exp) && exp > 0 ? exp * 1000 : undefined
  } catch {
    return undefined
  }
}

/**
 * Mint the inference JWT from the web session.
 *
 * This is the desktop app's own call: it returns the `modelBearerToken` that
 * `config.toml` stores as `experimental_bearer_token`. The token is
 * account-scoped, not per-model, and stays valid for months — refreshing it is
 * only needed after an explicit expiry or a sign-in change.
 *
 * @throws {AstudioSessionRejected} when the session no longer works, so the
 *   card can offer the QR form again.
 */
export async function fetchModelBearerToken(session: StoredAstudioSession): Promise<string> {
  const clientType = studioClientType()
  const payload = await readJson(new URL('auth/bearer-token', ASTUDIO_ACCOUNT_BASE).toString(), {
    method: 'POST',
    headers: {
      accept: 'application/json',
      cookie: accountCookie(session),
      clientType,
      studioVersion: ASTUDIO_STUDIO_VERSION,
      clientVersion: ASTUDIO_CLIENT_VERSION,
      'x-client-type': clientType,
    },
  })
  if (payload === undefined) throw new Error('AStudio did not answer the token request')
  const code = envelopeCode(payload)
  if (code === CODE_SESSION_INVALID) throw new AstudioSessionRejected('AStudio session expired')
  if (code !== 0) throw new Error(`AStudio refused the model token (code ${String(code)})`)
  const data = envelopeData(payload)
  const token = typeof data === 'object' && data !== null && !Array.isArray(data)
    ? text((data as Record<string, unknown>).modelBearerToken)
    : undefined
  if (token === undefined) throw new Error('AStudio returned no model token')
  return token
}

/** Parse the desktop catalog into the models this plugin serves. */
export function parseCatalog(payload: unknown): AstudioModel[] {
  const data = envelopeData(payload)
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return []
  const rows = (data as Record<string, unknown>).models
  if (!Array.isArray(rows)) return []
  const models: AstudioModel[] = []
  for (const entry of rows) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) continue
    const row = entry as Record<string, unknown>
    const id = text(row.slug)
    if (id === undefined) continue
    // `visibility: hide | none` rows exist in the catalog but the app does not
    // list them; honouring the same flags keeps the two pickers in step.
    if (row.visibility === 'hide' || row.visibility === 'none') continue
    if (row.supported_in_api === false) continue
    const levels = Array.isArray(row.supported_reasoning_levels)
      ? row.supported_reasoning_levels
        .map(level => typeof level === 'object' && level !== null ? text((level as Record<string, unknown>).effort) : undefined)
        .filter((level): level is string => level !== undefined)
      : []
    const modalities = Array.isArray(row.input_modalities) ? row.input_modalities.filter(m => typeof m === 'string') : []
    // Image input is decided by `input_modalities` alone. In the 3.8.5 catalog
    // `supports_image_detail_original` is `true` for every model, including the
    // text-only ones (observed: 11/11 true, only 2 with an `image` modality),
    // so using it as a capability flag marks text-only models as vision models
    // and their requests then fail upstream with `invalid_prompt`.
    const images = modalities.includes('image')
    const defaultEffort = text(row.default_reasoning_level)
    models.push({
      id,
      name: text(row.display_name) ?? id,
      ...positive(row.context_window) === undefined ? {} : { contextWindow: positive(row.context_window) as number },
      ...positive(row.max_output_tokens) === undefined ? {} : { maxTokens: positive(row.max_output_tokens) as number },
      ...levels.length === 0 ? {} : { reasoningEfforts: levels },
      ...defaultEffort === undefined ? {} : { defaultReasoningEffort: defaultEffort },
      ...images ? { supportsImages: true } : {},
    })
  }
  return models
}

/**
 * The account's official model catalog.
 *
 * Read from the desktop backend (not the web console): it is the list the app's
 * own picker renders, it states real context windows, and — unlike the console's
 * `bot/models/configs` rows — its slugs are exactly what the gateway accepts.
 *
 * The `clientType` / `studioVersion` / `clientVersion` triple is load-bearing:
 * AStudio 3.8.5 sends all three on this request, and without them the backend
 * answers the reduced model set it serves to unknown clients.
 *
 * @throws {AstudioSessionRejected} when the token is refused.
 */
export async function fetchCatalog(modelBearerToken: string): Promise<AstudioModel[]> {
  const payload = await readJson(ASTUDIO_CATALOG_URL, {
    method: 'GET',
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${modelBearerToken}`,
      clientType: studioClientType(),
      studioVersion: ASTUDIO_STUDIO_VERSION,
      clientVersion: ASTUDIO_CLIENT_VERSION,
    },
  })
  if (payload === undefined) throw new Error('AStudio catalog did not answer')
  if (envelopeCode(payload) === 401) throw new AstudioSessionRejected('AStudio model token expired')
  return parseCatalog(payload)
}

/** The account's two point pools. */
export async function fetchPoints(session: StoredAstudioSession): Promise<AstudioWebPoints> {
  const payload = await readJson(new URL('points/balance', ASTUDIO_ACCOUNT_BASE).toString(), {
    method: 'GET',
    headers: accountHeaders(session),
  })
  if (payload === undefined) throw new Error('AStudio points API did not answer')
  const code = envelopeCode(payload)
  if (code === CODE_SESSION_INVALID) throw new AstudioSessionRejected('AStudio session expired')
  if (code !== 0) throw new Error(`AStudio refused the points reading (code ${String(code)})`)
  const data = envelopeData(payload)
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error('AStudio points carried no data')
  const record = data as Record<string, unknown>
  const number = (value: unknown): number => {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  const expiresAt = text(record.activityNextExpireTime)
  return {
    general: number(record.totalBalance),
    spark: number(record.sparkTotalBalance),
    updatedAt: new Date().toISOString(),
    ...expiresAt === undefined ? {} : { expiresAt },
  }
}

/** The account's daily-login reward as the plan config reports it. */
export interface AstudioDailyPlan {
  enabled: boolean
  points: number
}

/** Read whether this account has a daily-login reward and how big it is. */
export async function fetchDailyPlan(session: StoredAstudioSession): Promise<AstudioDailyPlan | undefined> {
  const payload = await readJson(new URL('membership/plan-config', ASTUDIO_ACCOUNT_BASE).toString(), {
    method: 'GET',
    headers: accountHeaders(session),
  })
  if (payload === undefined || envelopeCode(payload) !== 0) return undefined
  const data = envelopeData(payload)
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return undefined
  const record = data as Record<string, unknown>
  const enabled = record.dailyLoginEnabled === true
  const plans = Array.isArray(record.plans) ? record.plans : []
  const first = plans.find(plan => typeof plan === 'object' && plan !== null) as Record<string, unknown> | undefined
  const points = Number(first?.dailyLoginPoints)
  return { enabled, points: Number.isFinite(points) ? points : 0 }
}

/** One pending client popup; only the fields the claim path reads. */
interface ClientPopup {
  popupId: number
  instanceKey: string
  componentType?: string
  popupCode?: string
}

/** The pending popups the account API lists. */
async function fetchPending(session: StoredAstudioSession): Promise<ClientPopup[]> {
  const payload = await readJson(new URL('client-popups/pending', ASTUDIO_ACCOUNT_BASE).toString(), {
    method: 'GET',
    headers: studioHeaders(session),
  })
  const code = envelopeCode(payload)
  if (code === CODE_SESSION_INVALID) throw new AstudioSessionRejected('AStudio session expired')
  if (payload === undefined || code !== 0) return []
  const data = envelopeData(payload)
  if (!Array.isArray(data)) return []
  const popups: ClientPopup[] = []
  for (const entry of data) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) continue
    const row = entry as Record<string, unknown>
    const popupId = Number(row.popupId)
    const instanceKey = typeof row.instanceKey === 'string' ? row.instanceKey : ''
    // `complete` upstream requires a positive safe integer id; anything else
    // (preview rows use -3) is not something this path can close.
    if (!Number.isSafeInteger(popupId) || popupId <= 0 || instanceKey === '') continue
    const componentType = typeof row.componentType === 'string' ? row.componentType : undefined
    const popupCode = typeof row.popupCode === 'string' ? row.popupCode : undefined
    popups.push({
      popupId,
      instanceKey,
      ...componentType === undefined ? {} : { componentType },
      ...popupCode === undefined ? {} : { popupCode },
    })
  }
  return popups
}

/** What one daily-reward claim did. */
export interface AstudioClaimResult {
  /** False when the popup list was empty (already collected today). */
  claimed: boolean
  /** Points the claim added, measured as the balance delta. */
  gained: number
  points: AstudioWebPoints
}

/**
 * Collect the account's daily-login reward.
 *
 * The desktop app's own sequence, in full: `init-app` is what makes the server
 * settle today's reward (without it `client-popups/pending` is empty all day),
 * then the reward popup is closed with `complete`. The credit lands on or
 * before `complete`; the amount is read as the balance delta because the popup
 * payload carries no figure.
 */
export async function claimDailyReward(session: StoredAstudioSession): Promise<AstudioClaimResult> {
  const before = await fetchPoints(session).catch(() => undefined)
  const headers = studioHeaders(session)
  const init = await readJson(new URL('tenant-app/v2/init-app', ASTUDIO_ACCOUNT_BASE).toString(), {
    method: 'POST',
    // AStudio 3.8.5 sends this with an empty body; the identity lives in the
    // headers (studioHeaders above).
    headers,
  })
  if (envelopeCode(init) === CODE_SESSION_INVALID) throw new AstudioSessionRejected('AStudio session expired')

  const reward = (await fetchPending(session)).find(
    popup => popup.componentType === 'DAILY_REWARD_DIALOG' || (popup.popupCode ?? '').includes('DAILY_LOGIN_REWARD'),
  )
  let claimed = false
  if (reward !== undefined) {
    const complete = await readJson(new URL('client-popups/complete', ASTUDIO_ACCOUNT_BASE).toString(), {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ popupId: reward.popupId, instanceKey: reward.instanceKey }),
    })
    claimed = envelopeCode(complete) === 0
  }
  // The ledger can lag the completion by a moment; a short settle keeps the
  // measured delta from reading as zero on a legitimate claim.
  if (claimed) await new Promise(resolve => setTimeout(resolve, 800))
  const points = await fetchPoints(session)
  const gained = claimed && before !== undefined ? Math.max(0, points.general - before.general) : 0
  return { claimed, gained, points }
}

/** Mint a ticket handle from AStudio's own alphabet. */
export function createWechatFd(): string {
  const bytes = randomBytes(8)
  return Array.from(bytes, byte => FD_ALPHABET[byte % FD_ALPHABET.length]).join('')
}

/** Shape-check a ticket that came from the browser. */
export function isTicket(value: string): boolean {
  return FD_PATTERN.test(value)
}

/** Build one SSO URL with the ticket attached. */
function ssoUrl(pathname: string, fd: string): string {
  const url = new URL(pathname, ASTUDIO_SSO_BASE)
  url.searchParams.set('fd', fd)
  return url.toString()
}

/** One account bound to the scanning WeChat identity, with its cookie. */
export interface ScannedAccount extends AstudioWebAccount {
  ssoSessionId: string
}

/** What one scan answered. */
export interface WechatScan {
  accounts: ScannedAccount[]
  avatar?: string
}

/**
 * Parse the scan answer.
 *
 * An entry carries `uid`/`ssoSessionId` directly, or a `ssoUrl` pointing at
 * `/login/setcookies` with both as query parameters. An entry with neither is
 * dropped rather than guessed at.
 */
export function parseWechatScan(data: unknown): WechatScan {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return { accounts: [] }
  const record = data as Record<string, unknown>
  const avatar = text(record.headimgurl)
  const raw = Array.isArray(record.infoList) ? record.infoList : []
  const accounts: ScannedAccount[] = []
  const ssoOrigin = new URL(ASTUDIO_SSO_BASE).origin
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) continue
    const row = entry as Record<string, unknown>
    let accountId = text(row.uid) ?? ''
    let ssoSessionId = text(row.ssoSessionId) ?? ''
    const ssoLink = text(row.ssoUrl)
    if ((accountId === '' || ssoSessionId === '') && ssoLink !== undefined) {
      try {
        const parsed = new URL(ssoLink)
        if (parsed.origin === ssoOrigin && parsed.pathname.replace(/\/+$/u, '') === '/login/setcookies') {
          accountId = accountId || (parsed.searchParams.get('account_id')?.trim() ?? '')
          ssoSessionId = ssoSessionId || (parsed.searchParams.get('ssoSessionId')?.trim() ?? '')
        }
      } catch {
        // A malformed URL is an unusable entry, not a reason to fail the scan.
      }
    }
    if (accountId === '' || ssoSessionId === '') continue
    const username = text(row.username)
    accounts.push({ accountId, ssoSessionId, ...username === undefined ? {} : { username } })
  }
  return { accounts, ...avatar === undefined ? {} : { avatar } }
}

/** Mint a ticket and fetch its QR image as a data URL. */
export async function startQr(timeoutMs = DEFAULT_TIMEOUT_MS): Promise<AstudioQrStart | undefined> {
  const fd = createWechatFd()
  const payload = await readJson(ssoUrl('SSOService/wx/scanlogin/qrcode', fd), {
    method: 'GET',
    headers: { accept: 'application/json', 'x-requested-with': 'XMLHttpRequest' },
  }, timeoutMs)
  if (payload === undefined || envelopeCode(payload) !== 0) return undefined
  const imageUrl = text(envelopeData(payload))
  if (imageUrl === undefined) return undefined
  try {
    // The app insists on WeChat's own host; anything else is a redirect this
    // module will not follow with a data URL on the other end.
    const parsed = new URL(imageUrl)
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'mp.weixin.qq.com') return undefined
    const response = await fetch(imageUrl, { signal: AbortSignal.timeout(timeoutMs) })
    if (!response.ok) return undefined
    const bytes = Buffer.from(await response.arrayBuffer())
    if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return undefined
    const type = response.headers.get('content-type')?.split(';')[0]?.trim() || 'image/jpeg'
    if (!type.startsWith('image/')) return undefined
    return { fd, image: `data:${type};base64,${bytes.toString('base64')}`, expiresAtMs: Date.now() + 60_000 }
  } catch {
    return undefined
  }
}

/** What one poll of a ticket answered, with the account when it finished. */
export type QrPollResult =
  | { status: 'pending' }
  | { status: 'unexpired-unavailable' }
  | { status: 'unbound' }
  | { status: 'select-account'; accounts: AstudioWebAccount[] }
  | { status: 'authenticated'; session: StoredAstudioSession }

/** What a pasted cookie string yielded. */
export interface AstudioPastedSession {
  ssoSessionId: string
  accountId: string
}

/** `ssoSessionId` is a UUID; this is the only shape the SSO issues. */
const SSO_SESSION_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu

/** `account_id` is a plain decimal account number. */
const ACCOUNT_ID_PATTERN = /^[1-9][0-9]{0,18}$/u

/**
 * Pull a session out of whatever the user pasted.
 *
 * Accepts a whole `Cookie:` header, the console's `authorization` value
 * (`ssoSessionId=…; account_id=…`), the two lines copied out of DevTools'
 * application pane, or a URL segment left in the address bar after sign-in
 * (`…?ssoSessionId=…&account_id=…`). Anything else is rejected rather than
 * guessed at: an incomplete pair would only fail later, at the token call.
 *
 * @returns the pair, or `undefined` when either half is missing or malformed.
 */
export function parsePastedSession(input: string): AstudioPastedSession | undefined {
  const read = (names: readonly string[]): string | undefined => {
    for (const name of names) {
      // Separators seen in practice: `=` (Cookie header, URL query, the
      // console's authorization value) and whitespace/tab/newline (the
      // Application pane's name-value grid, which copies as two lines).
      const found = new RegExp(`(?:^|[^A-Za-z0-9_-])${name}\\s*[=:]\\s*"?([^;\\s"&]+)`, 'iu').exec(input)
        ?? new RegExp(`(?:^|[^A-Za-z0-9_-])${name}\\s+"?([^;\\s"&]+)`, 'iu').exec(input)
      if (found?.[1] !== undefined && found[1].trim() !== '') return found[1].trim()
    }
    return undefined
  }
  const ssoSessionId = read(['ssoSessionId', 'sso_sessionid'])
  const accountId = read(['account_id', 'accountId'])
  if (ssoSessionId === undefined || accountId === undefined) return undefined
  if (!SSO_SESSION_PATTERN.test(ssoSessionId)) return undefined
  if (!ACCOUNT_ID_PATTERN.test(accountId)) return undefined
  return { ssoSessionId, accountId }
}

/**
 * Turn a pasted cookie pair into a working session.
 *
 * `/auth/bearer-token` doubles as the proof: a session the account API accepts
 * is one whose JWT it will mint, so a stale paste fails here instead of on the
 * first conversation.
 *
 * @throws {AstudioSessionRejected} when the account API refuses the pair.
 */
export async function sessionFromPasted(
  pasted: AstudioPastedSession,
  nickname?: string,
): Promise<StoredAstudioSession> {
  const base: StoredAstudioSession = {
    ssoSessionId: pasted.ssoSessionId,
    accountId: pasted.accountId,
    ...nickname === undefined || nickname.trim() === '' ? {} : { nickname: nickname.trim() },
  }
  const token = await fetchModelBearerToken(base)
  const expiresAt = jwtExpiresAt(token)
  return {
    ...base,
    modelBearerToken: token,
    ...expiresAt === undefined ? {} : { modelTokenExpiresAt: expiresAt },
  }
}

/**
 * Read a ticket's scan state once.
 *
 * A single scan can carry several accounts (one WeChat identity, several
 * AStudio accounts), so the caller passes back the `accountId` it picked and
 * this re-reads the ticket — the SSO keeps answering with the list while the
 * ticket lives.
 */
export async function pollQr(fd: string, accountId?: string, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<QrPollResult> {
  if (!isTicket(fd)) return { status: 'unexpired-unavailable' }
  const payload = await readJson(ssoUrl('SSOService/wx/scanlogin/uids', fd), {
    method: 'GET',
    headers: { accept: 'application/json', 'x-requested-with': 'XMLHttpRequest' },
  }, timeoutMs)
  if (payload === undefined) return { status: 'unexpired-unavailable' }
  const code = envelopeCode(payload)
  if (code === CODE_PENDING) return { status: 'pending' }
  if (code !== 0) return { status: 'unexpired-unavailable' }

  const scan = parseWechatScan(envelopeData(payload))
  if (scan.accounts.length === 0) return { status: 'unbound' }
  if (scan.accounts.length > 1 && accountId === undefined) {
    return {
      status: 'select-account',
      accounts: scan.accounts.map(account => ({
        accountId: account.accountId,
        ...account.username === undefined ? {} : { username: account.username },
      })),
    }
  }

  const chosen = accountId === undefined
    ? scan.accounts[0]
    : scan.accounts.find(account => account.accountId === accountId)
  if (chosen === undefined) return { status: 'unbound' }

  // The token call does double duty: it proves the session works and it is
  // where the inference credential comes from. A session the account API
  // refuses is not persisted.
  const session: StoredAstudioSession = {
    ssoSessionId: chosen.ssoSessionId,
    accountId: chosen.accountId,
    ...chosen.username === undefined ? {} : { nickname: chosen.username },
  }
  const token = await fetchModelBearerToken(session)
  const expiresAt = jwtExpiresAt(token)
  return {
    status: 'authenticated',
    session: {
      ...session,
      modelBearerToken: token,
      ...expiresAt === undefined ? {} : { modelTokenExpiresAt: expiresAt },
    },
  }
}
