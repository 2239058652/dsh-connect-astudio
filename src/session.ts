/**
 * Persist the AStudio account session next to the user's other DSH state.
 *
 * Two credentials are stored:
 *
 * - `ssoSessionId` + `accountId` — the pair the account API and the WeChat QR
 *   flow speak; everything account-shaped (points, models, daily reward) uses
 *   them.
 * - `modelBearerToken` — the JWT `POST auth/bearer-token` issues for inference.
 *   It is what the desktop app writes as `experimental_bearer_token`, and it
 *   authenticates `POST /model-gateway/v1/responses`.
 *
 * The file lives under `$DSH_HOME` (default `~/.dsh`), holds nothing else, and
 * is written owner-only where the platform honours a mode.
 *
 * @module dsh-connect-astudio/session
 */

import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** Overrides the state directory; a test and a non-standard install use it. */
export const ASTUDIO_STATE_DIR_ENV = 'ASTUDIO_STATE_DIR'

/** What gets persisted: the session plus who it belongs to. */
export interface StoredAstudioSession {
  ssoSessionId: string
  accountId: string
  /** Inference JWT; absent until the first refresh succeeds. */
  modelBearerToken?: string
  /** Epoch ms the JWT stops being valid, decoded from its own `exp`. */
  modelTokenExpiresAt?: number
  nickname?: string
  savedAt?: string
}

/** DSH's own home, where profiles and sessions already live. */
function dshHome(): string {
  const configured = process.env.DSH_HOME
  if (configured !== undefined && configured.trim() !== '') return configured.trim()
  return join(homedir(), '.dsh')
}

/** Absolute path of the session file. */
export function astudioSessionPath(): string {
  const override = process.env[ASTUDIO_STATE_DIR_ENV]
  if (override !== undefined && override.trim() !== '') return join(override.trim(), 'astudio-session.json')
  return join(dshHome(), 'dsh-connect-astudio', 'session.json')
}

/** A non-blank trimmed string, or undefined. */
function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

/**
 * Read the stored session, or `undefined` when none was ever saved.
 *
 * A corrupt or unreadable file reads as "not signed in" rather than throwing:
 * losing the session must degrade to the sign-in form, never break startup.
 */
export async function readAstudioSession(path = astudioSessionPath()): Promise<StoredAstudioSession | undefined> {
  try {
    const text_ = await readFile(path, 'utf8')
    const value: unknown = JSON.parse(text_)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
    const record = value as Record<string, unknown>
    const ssoSessionId = text(record.ssoSessionId)
    const accountId = text(record.accountId)
    if (ssoSessionId === undefined || accountId === undefined) return undefined
    const modelBearerToken = text(record.modelBearerToken)
    const expiresAt = Number(record.modelTokenExpiresAt)
    const nickname = text(record.nickname)
    const savedAt = text(record.savedAt)
    return {
      ssoSessionId,
      accountId,
      ...modelBearerToken === undefined ? {} : { modelBearerToken },
      ...Number.isFinite(expiresAt) && expiresAt > 0 ? { modelTokenExpiresAt: expiresAt } : {},
      ...nickname === undefined ? {} : { nickname },
      ...savedAt === undefined ? {} : { savedAt },
    }
  } catch {
    return undefined
  }
}

/**
 * Store the session, or delete the file when `undefined` is passed.
 *
 * Returns `false` when the write failed — a read-only home, a sandbox denial —
 * so the caller can tell the user the sign-in lasts only this process.
 */
export async function writeAstudioSession(
  session: StoredAstudioSession | undefined,
  path = astudioSessionPath(),
): Promise<boolean> {
  try {
    if (session === undefined || session.ssoSessionId === '') {
      await rm(path, { force: true })
      return true
    }
    await mkdir(dirname(path), { recursive: true })
    const payload: StoredAstudioSession = { ...session, savedAt: new Date().toISOString() }
    await writeFile(path, `${JSON.stringify(payload, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
    // `mode` is ignored when the file already existed, so tighten it explicitly.
    // Windows has no POSIX mode; there the user's own ACL is the protection.
    await chmod(path, 0o600).catch(() => undefined)
    return true
  } catch {
    return false
  }
}
