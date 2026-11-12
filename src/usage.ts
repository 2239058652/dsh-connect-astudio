/**
 * Today's traffic through this plugin, counted from the gateway's own usage
 * figures.
 *
 * AStudio's points ledger is not a usable meter here: the plugin's calls do
 * not deduct points at all (the desktop client settles points per AC turn, and
 * the plugin is not in that path), so a balance delta would read zero forever.
 * What is measurable is what the gateway returns in each stream's final
 * `usage` object, so that is what this counts.
 *
 * @module dsh-connect-astudio/usage
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** Overrides the state directory, matching the session store. */
export const ASTUDIO_STATE_DIR_ENV = 'ASTUDIO_STATE_DIR'

/** AStudio resets its daily pools at Beijing midnight. */
const LEDGER_TIMEZONE = 'Asia/Shanghai'

/** One day's counters. */
export interface UsageRecord {
  /** `YYYY-MM-DD` in the ledger's timezone. */
  day: string
  /** Requests that reached the gateway. */
  calls: number
  inputTokens: number
  outputTokens: number
}

/** The current `YYYY-MM-DD` in the ledger's timezone. */
export function ledgerDay(now = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: LEDGER_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(now))
}

function stateDir(): string {
  const override = process.env[ASTUDIO_STATE_DIR_ENV]
  if (override !== undefined && override.trim() !== '') return override.trim()
  const dshHome = process.env.DSH_HOME
  const home = dshHome !== undefined && dshHome.trim() !== '' ? dshHome.trim() : join(homedir(), '.dsh')
  return join(home, 'dsh-connect-astudio')
}

/** Absolute path of the usage record. */
export function usagePath(): string {
  return join(stateDir(), 'usage.json')
}

function finite(value: unknown): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : 0
}

/** Read the record, or `undefined` when there is none or it cannot be read. */
export async function readUsage(path = usagePath()): Promise<UsageRecord | undefined> {
  try {
    const value: unknown = JSON.parse(await readFile(path, 'utf8'))
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
    const record = value as Record<string, unknown>
    const day = typeof record.day === 'string' ? record.day : ''
    if (day === '') return undefined
    return {
      day,
      calls: finite(record.calls),
      inputTokens: finite(record.inputTokens),
      outputTokens: finite(record.outputTokens),
    }
  } catch {
    return undefined
  }
}

/** Persist the record; a failure is a lost counter, never a broken plugin. */
export async function writeUsage(record: UsageRecord, path = usagePath()): Promise<void> {
  try {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, `${JSON.stringify(record, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  } catch {
    // Nothing to degrade: the next request starts the counter again.
  }
}

/** Roll the record over when the day changed. */
export function rollDay(record: UsageRecord | undefined, now = Date.now()): UsageRecord {
  const day = ledgerDay(now)
  if (record !== undefined && record.day === day) return record
  return { day, calls: 0, inputTokens: 0, outputTokens: 0 }
}

/** Add one completed request to the record. */
export function addUsage(record: UsageRecord, usage: { input?: number, output?: number }): UsageRecord {
  return {
    ...record,
    calls: record.calls + 1,
    inputTokens: record.inputTokens + finite(usage.input),
    outputTokens: record.outputTokens + finite(usage.output),
  }
}

