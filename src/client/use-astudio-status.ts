/** Shared status transport for every browser surface this plugin contributes. */

import { useCallback, useEffect, useRef, useState } from 'react'
import { ASTUDIO_STATUS_PATH } from '../status-paths.ts'
import type { AstudioWebStatus } from '../status-paths.ts'
import type { AstudioSettingsKey } from './locales.ts'

/** Translation function bound to this plugin's locale namespace. */
export type Translate = (key: AstudioSettingsKey, params?: Record<string, unknown>) => string

/** What a card needs to render and refresh the host status document. */
export interface AstudioStatusController {
  status: AstudioWebStatus
  busy: boolean
  /** `true` asks the host to re-pull the catalog and the points reading. */
  refresh: (force?: boolean) => Promise<void>
  /** Re-read the status document only; no upstream call, no busy animation. */
  reload: () => Promise<void>
}

/** Shortest time the refresh control stays visibly busy. */
const MIN_BUSY_MS = 600

/**
 * Poll the host status route.
 *
 * `pollMs` is optional: the full page keeps the account fresh in the background
 * only while signed in; the sign-in card refreshes on demand.
 */
export function useAstudioStatus(
  t: Translate,
  options: { pollMs?: number } = {},
): AstudioStatusController {
  const { pollMs } = options
  const [status, setStatus] = useState<AstudioWebStatus>({ status: 'signed-out' })
  const [busy, setBusy] = useState(false)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const load = useCallback(async (signal?: AbortSignal, force = false): Promise<void> => {
    try {
      const response = await fetch(force ? `${ASTUDIO_STATUS_PATH}?refresh=1` : ASTUDIO_STATUS_PATH, {
        headers: { accept: 'application/json' },
        credentials: 'same-origin',
        ...signal === undefined ? {} : { signal },
      })
      const value = (await response.json().catch(() => undefined)) as AstudioWebStatus | undefined
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      if (mounted.current && signal?.aborted !== true && value !== undefined) setStatus(value)
    } catch (error) {
      if (mounted.current && signal?.aborted !== true) {
        setStatus({ status: 'error', message: error instanceof Error ? error.message : t('requestFailed') })
      }
    }
  }, [t])

  const refresh = useCallback(async (force = false): Promise<void> => {
    setBusy(true)
    const started = Date.now()
    try {
      await load(undefined, force)
    } finally {
      // A reply fast enough to skip the animation reads as a dead button, so
      // hold the busy state long enough to be seen.
      const elapsed = Date.now() - started
      if (elapsed < MIN_BUSY_MS) await new Promise(resolve => window.setTimeout(resolve, MIN_BUSY_MS - elapsed))
      if (mounted.current) setBusy(false)
    }
  }, [load])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => { controller.abort() }
  }, [load])

  useEffect(() => {
    if (pollMs === undefined || status.status !== 'signed-in') return
    const controller = new AbortController()
    const timer = window.setInterval(() => { void load(controller.signal) }, pollMs)
    return () => {
      window.clearInterval(timer)
      controller.abort()
    }
  }, [load, pollMs, status.status])

  return { status, busy, refresh, reload: load }
}
