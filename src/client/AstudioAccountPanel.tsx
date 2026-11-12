/**
 * Account, points and model table for the full-page surface.
 *
 * Presentational: the page owns the status transport, so a single poll feeds
 * everything below.
 */

import { useState } from 'react'
import type { ReactElement } from 'react'
import {
  Button,
  IconRefreshOutlineMedium,
  StateDot,
  Tag,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { StateDotState } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AstudioWebModel, AstudioWebStatus } from '../status-paths.ts'
import { ASTUDIO_CLAIM_PATH, ASTUDIO_LOGOUT_PATH } from '../status-paths.ts'
import type { Translate } from './use-astudio-status.ts'
import { AstudioSignInPanel } from './AstudioSignInPanel.tsx'
import { CSS } from './card-css.ts'

function dotState(status: AstudioWebStatus['status']): StateDotState {
  switch (status) {
    case 'signed-in': return 'done'
    case 'error': return 'error'
    default: return 'idle'
  }
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat(undefined).format(value)
}

function formatTime(ms: number): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ms))
}

/** Compact token count: 262144 → `262K`, 1_048_576 → `1M`. */
function formatContext(value: number): string {
  if (value >= 1_000_000) {
    const millions = value / 1_000_000
    return `${Math.round(millions * 10) / 10}M`
  }
  if (value >= 1000) return `${Math.round(value / 1000)}K`
  return String(value)
}

function renderModelRow(model: AstudioWebModel, t: Translate): ReactElement {
  const off = model.disabled === true
  return (
    <div key={model.id} className={CSS.tableRow} role="row">
      <span className={CSS.tableCell} role="gridcell">
        <span className={off ? `${CSS.listName} ${CSS.listNameOff}` : CSS.listName}>{model.name}</span>
        {off ? <span className={CSS.pillOff}>{t('badgeDisabled')}</span> : null}
      </span>
      <span className={CSS.tableCell} role="gridcell">
        {model.contextWindow === undefined
          ? <span className={CSS.ctx}>{t('modelsContextNone')}</span>
          : <span className={CSS.ctx}>{formatContext(model.contextWindow)}</span>}
      </span>
      <span className={CSS.tableCell} role="gridcell">
        {model.image === true
          ? <span className={CSS.pill}>{t('modelsColImage')}</span>
          : <span className={CSS.dash}>—</span>}
      </span>
    </div>
  )
}

/** One labelled number: the general or the Spark point pool. */
function PointsTile({ label, value, hint }: { label: string; value: number; hint: string }): ReactElement {
  return (
    <div className={CSS.tile}>
      <div className={CSS.tileLabel}>{label}</div>
      <div className={CSS.tileValue}>{formatNumber(value)}</div>
      <div className={CSS.tileHint}>{hint}</div>
    </div>
  )
}

/** Props for {@link AstudioAccountPanel}. */
export interface AstudioAccountPanelProps {
  t: Translate
  status: AstudioWebStatus
  busy: boolean
  onRefresh: () => void
  /** Re-read the status after a sign-in or sign-out changed the credential. */
  onCredentialChanged: (account?: string) => void
}

export function AstudioAccountPanel({ t, status, busy, onRefresh, onCredentialChanged }: AstudioAccountPanelProps): ReactElement {
  const [tab, setTab] = useState<'account' | 'models'>('account')
  const [signingOut, setSigningOut] = useState(false)
  const [claiming, setClaiming] = useState(false)
  const [claimMessage, setClaimMessage] = useState<string | undefined>(undefined)
  const label =
    status.status === 'signed-in'
      ? status.nickname === undefined
        ? t('signedInAs', { account: status.account ?? '' })
        : t('signedInAs', { account: status.nickname })
      : status.status === 'error'
        ? t('requestFailed')
        : t('signedOut')
  const updatedMs = status.status === 'signed-in' && status.points?.updatedAt !== undefined
    ? Date.parse(status.points.updatedAt)
    : Number.NaN
  const expiresMs = status.status === 'signed-in' && status.points?.expiresAt !== undefined
    ? Date.parse(status.points.expiresAt)
    : Number.NaN
  const models = status.status === 'signed-in' ? status.models : undefined
  // The reward is one per Beijing day; the host records the day it collected, so
  // the button can go dead instead of spending two upstream calls on a no-op.
  const todayKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  const reward = status.status === 'signed-in' ? status.reward : undefined
  const claimedToday = reward !== undefined && reward.day === todayKey
  const claimedAtMs = reward?.claimedAt === undefined ? undefined : Date.parse(reward.claimedAt)

  const signOut = async (): Promise<void> => {
    setSigningOut(true)
    try {
      await fetch(ASTUDIO_LOGOUT_PATH, {
        method: 'POST',
        headers: { accept: 'application/json' },
        credentials: 'same-origin',
      })
    } catch {
      // The local session is dropped host-side even when the request fails, so
      // a transport error must not leave the card stuck.
    } finally {
      setSigningOut(false)
      onCredentialChanged()
    }
  }

  const claim = async (): Promise<void> => {
    setClaiming(true)
    setClaimMessage(undefined)
    try {
      const response = await fetch(ASTUDIO_CLAIM_PATH, {
        method: 'POST',
        headers: { accept: 'application/json' },
        credentials: 'same-origin',
      })
      const value = await response.json().catch(() => undefined) as {
        ok?: boolean
        claimed?: boolean
        gained?: number
        error?: string
      } | undefined
      if (!response.ok || value?.ok !== true) throw new Error(value?.error ?? `HTTP ${response.status}`)
      setClaimMessage(value.claimed === true ? t('claimGained', { points: value.gained ?? 0 }) : t('claimedToday'))
      onRefresh()
    } catch (failure: unknown) {
      setClaimMessage(t('claimFailed', { message: failure instanceof Error ? failure.message : String(failure) }))
    } finally {
      setClaiming(false)
    }
  }

  return (
    <section className={CSS.panel}>
      <div className={CSS.section}>
        <div className={CSS.row}>
          <div className={CSS.status} role="status">
            <StateDot state={dotState(status.status)} />
            <span>{label}</span>
            {status.status === 'signed-in' && status.nickname !== undefined
              ? <Tag tone="neutral">{status.account ?? ''}</Tag>
              : null}
          </div>
          <span className={CSS.listMeta}>
            {status.status === 'signed-in'
              ? (
                <Button variant="outline" size="sm" disabled={signingOut} onClick={() => void signOut()}>
                  {t('signOut')}
                </Button>
              )
              : null}
            <Button variant="outline" size="sm" disabled={busy} onClick={onRefresh}>
              <span className={CSS.refreshInner}>
                <IconRefreshOutlineMedium className={busy ? CSS.refreshSpin : undefined} />
                <span>{busy ? t('refreshing') : t('refresh')}</span>
              </span>
            </Button>
          </span>
        </div>
      </div>
      {status.status === 'signed-in'
        ? (
          <>
            <div className={CSS.tabs} role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'account'}
                className={tab === 'account' ? `${CSS.tab} ${CSS.tabActive}` : CSS.tab}
                onClick={() => setTab('account')}
              >
                {t('tabPoints')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'models'}
                className={tab === 'models' ? `${CSS.tab} ${CSS.tabActive}` : CSS.tab}
                onClick={() => setTab('models')}
              >
                {t('tabModels')}
              </button>
            </div>
            {tab === 'account'
              ? (
                <div className={CSS.section}>
                  <h3 className={CSS.heading}>{t('pointsHeading')}</h3>
                  {status.points === undefined
                    ? <p className={CSS.text}>{t('pointsUnavailable')}</p>
                    : (
                      <>
                        <div className={CSS.tiles}>
                          <PointsTile
                            label={t('generalPoints')}
                            value={status.points.general}
                            hint={t('generalPointsHint')}
                          />
                          <PointsTile
                            label={t('sparkPoints')}
                            value={status.points.spark}
                            hint={t('sparkPointsHint')}
                          />
                        </div>
                        {status.daily === undefined || status.daily.enabled === false
                          ? null
                          : (
                            <div className={CSS.actions}>
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={claiming || claimedToday}
                                onClick={() => void claim()}
                              >
                                {claiming
                                  ? t('claiming')
                                  : claimedToday
                                    ? t('claimedToday')
                                    : `${t('claimDaily')}${status.daily.points > 0 ? ` +${status.daily.points}` : ''}`}
                              </Button>
                              {claimMessage !== undefined
                                ? <span className={CSS.hint}>{claimMessage}</span>
                                : claimedToday && claimedAtMs !== undefined && !Number.isNaN(claimedAtMs)
                                  ? <span className={CSS.hint}>{t('claimedAt', { time: formatTime(claimedAtMs) })}</span>
                                  : null}
                            </div>
                          )}
                        {Number.isNaN(updatedMs) ? null : <p className={CSS.hint}>{t('updatedAt', { time: formatTime(updatedMs) })}</p>}
                        {Number.isNaN(expiresMs) ? null : <p className={CSS.hint}>{t('expiresAt', { time: formatTime(expiresMs) })}</p>}
                      </>
                    )}
                  {status.pointsError === undefined
                    ? null
                    : <p className={CSS.error}>{t('pointsError', { message: status.pointsError })}</p>}
                </div>
              )
              : (
                <div className={CSS.section}>
                  <div className={CSS.row}>
                    <h3 className={CSS.heading}>{t('modelsHeading')}</h3>
                    <Tag tone="neutral">{t('modelsTag', { count: status.modelCount })}</Tag>
                  </div>
                  {models === undefined
                    ? null
                    : (
                      <div className={CSS.table} role="grid">
                        <div className={CSS.tableHeader} role="row">
                          <span role="columnheader">{t('modelsColModel')}</span>
                          <span role="columnheader">{t('modelsColContext')}</span>
                          <span role="columnheader">{t('modelsColImage')}</span>
                        </div>
                        {models.map(model => renderModelRow(model, t))}
                      </div>
                    )}
                  {models === undefined ? null : <p className={CSS.hint}>{t('modelsSwitchWhere')}</p>}
                </div>
              )}
          </>
        )
        : null}
      {status.status === 'signed-out'
        ? (
          <>
            <p className={CSS.text}>{t('signInHint')}</p>
            <AstudioSignInPanel t={t} onSignedIn={onCredentialChanged} />
          </>
        )
        : null}
      {status.status === 'error' ? <p className={CSS.error}>{status.message}</p> : null}
    </section>
  )
}


