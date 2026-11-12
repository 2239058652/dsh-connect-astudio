/**
 * The daily-login reward bookkeeping.
 *
 * The upstream settles one reward per calendar day, so the plugin has to know
 * which day it last collected for two reasons: to decide whether an automatic
 * run should fire at all, and to render a button that cannot be pressed again
 * once the day is done. The record lives beside the session.
 *
 * "Today" is Beijing time throughout — the same day boundary the account API
 * uses, and the reason a machine in another zone still collects at the right
 * moment.
 *
 * @module dsh-connect-astudio/reward
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** Overrides the state directory, matching the session store. */
export const ASTUDIO_STATE_DIR_ENV = 'ASTUDIO_STATE_DIR'

/** The account settles its daily pools at Beijing midnight. */
const LEDGER_TIMEZONE = 'Asia/Shanghai'

/** What the plugin remembers about the last collection. */
export interface RewardState {
  /** `YYYY-MM-DD` in the ledger's timezone. */
  day: string
  /** ISO instant the claim completed. */
  claimedAt?: string
  /** Points the claim added, when the balance delta could be read. */
  gained?: number
}

/** The current `YYYY-MM-DD` in the ledger's timezone. */
export function rewardDay(now = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: LEDGER_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(now))
}

/** The ordinal hour of the ledger's day, used to pick a sane automatic time. */
export function ledgerHour(now = Date.now()): number {
  return Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: LEDGER_TIMEZONE,
    hour: '2-digit',
    hour12: false,
  }).format(new Date(now)))
}

function stateDir(): string {
  const override = process.env[ASTUDIO_STATE_DIR_ENV]
  if (override !== undefined && override.trim() !== '') return override.trim()
  const dshHome = process.env.DSH_HOME
  const home = dshHome !== undefined && dshHome.trim() !== '' ? dshHome.trim() : join(homedir(), '.dsh')
  return join(home, 'dsh-connect-astudio')
}

/** Absolute path of the reward record. */
export function rewardPath(): string {
  return join(stateDir(), 'reward.json')
}

/** Read the record, or `undefined` when there is none or it cannot be read. */
export async function readRewardState(path = rewardPath()): Promise<RewardState | undefined> {
  try {
    const value: unknown = JSON.parse(await readFile(path, 'utf8'))
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
    const record = value as Record<string, unknown>
    const day = typeof record.day === 'string' ? record.day : ''
    if (day === '') return undefined
    const claimedAt = typeof record.claimedAt === 'string' && record.claimedAt !== '' ? record.claimedAt : undefined
    const gained = Number(record.gained)
    return {
      day,
      ...claimedAt === undefined ? {} : { claimedAt },
      ...Number.isFinite(gained) && gained >= 0 ? { gained } : {},
    }
  } catch {
    return undefined
  }
}

/** Persist the record; a failure only means the next run retries. */
export async function writeRewardState(state: RewardState, path = rewardPath()): Promise<void> {
  try {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, `${JSON.stringify(state, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  } catch {
    // Nothing to degrade: an unrecorded claim is retried and the server's own
    // idempotency keeps it from double-crediting.
  }
}

/** Whether the record already covers the current ledger day. */
export function claimedToday(state: RewardState | undefined, now = Date.now()): boolean {
  return state !== undefined && state.day === rewardDay(now)
}
