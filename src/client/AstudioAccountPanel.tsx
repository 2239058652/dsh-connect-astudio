/**
 * Account, points and model table for the full-page surface.
 *
 * Presentational: the page owns the status transport, so a single poll feeds
 * everything below.
 */

import { useState } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import {
  Button,
  IconRefreshOutlineMedium,
  StateDot,
  Tag,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { StateDotState } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AstudioWebModel, AstudioWebStatus } from '../status-paths.ts'
import { ASTUDIO_CLAIM_PATH, ASTUDIO_LOGOUT_PATH, ASTUDIO_SWITCH_PATH } from '../status-paths.ts'
import type { Translate } from './use-astudio-status.ts'
import { AstudioSignInPanel } from './AstudioSignInPanel.tsx'
import { CSS } from './card-css.ts'

/**
 * The model table's column track, inline rather than in the stylesheet.
 *
 * A client-module reload can leave a previous build's stylesheet in the
 * document, and a stale column track there silently reflows six cells into
 * three — headers land mid-row and checkboxes drop to a second line. An inline
 * value is emitted by the same bundle that renders the cells, so markup and
 * geometry can never disagree.
 */
const GRID: CSSProperties = {
  gridTemplateColumns: 'minmax(150px, 1.6fr) minmax(130px, 1.4fr) 76px 92px 56px 56px',
}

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

function renderModelRow(
  model: AstudioWebModel,
  t: Translate,
  options: { busy: boolean, onToggle: (id: string, disabled: boolean) => void },
): ReactElement {
  const off = model.disabled === true
  return (
    <div
      key={model.id}
      className={off ? `${CSS.tableRow} ${CSS.tableRowOff}` : CSS.tableRow}
      style={GRID}
      role="row"
    >
      <span className={CSS.tableCell} role="gridcell">
        <code className={CSS.tableId} title={model.id}>{model.id}</code>
      </span>
      <span className={CSS.tableCell} role="gridcell">
        <span className={CSS.listName} title={model.name}>{model.name}</span>
      </span>
      <span className={CSS.tableCell} role="gridcell">
        {model.contextWindow === undefined
          ? <span className={CSS.dash}>—</span>
          : <span className={CSS.ctx}>{formatContext(model.contextWindow)}</span>}
      </span>
      <span className={CSS.tableCell} role="gridcell">
        {model.reasoningEfforts === undefined || model.reasoningEfforts.length === 0
          ? <span className={CSS.dash}>—</span>
          : <span className={CSS.ctx}>{model.reasoningEfforts.join('/')}</span>}
      </span>
      <span className={CSS.tableCell} role="gridcell">
        {model.image === true
          ? <span className={CSS.tableYes}>✓</span>
          : <span className={CSS.dash}>—</span>}
      </span>
      <span className={CSS.tableCell} role="gridcell">
        <input
          type="checkbox"
          className={CSS.tableSwitch}
          checked={!off}
          disabled={options.busy}
          aria-label={model.name}
          title={off ? t('switchHidden') : t('switchShown')}
          onChange={event => options.onToggle(model.id, !event.target.checked)}
        />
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
  /** Re-read the status without going upstream; a model switch only needs this. */
  onReload: () => Promise<void>
  /** Re-read the status after a sign-in or sign-out changed the credential. */
  onCredentialChanged: (account?: string) => void
}

export function AstudioAccountPanel({ t, status, busy, onRefresh, onReload, onCredentialChanged }: AstudioAccountPanelProps): ReactElement {
  const [tab, setTab] = useState<'account' | 'models'>('account')
  const [signingOut, setSigningOut] = useState(false)
  const [claiming, setClaiming] = useState(false)
  const [claimMessage, setClaimMessage] = useState<string | undefined>(undefined)
  /** The model whose switch is mid-write; every switch is dead while it runs. */
  const [switching, setSwitching] = useState<string | undefined>(undefined)
  const [switchMessage, setSwitchMessage] = useState<string | undefined>(undefined)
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

  /**
   * Hide or show one model, then re-read the status.
   *
   * No optimistic update: the checkbox reflects what the host actually stored,
   * so a rejected settings write leaves the table telling the truth instead of
   * showing a switch that silently reverts on the next poll.
   */
  const toggleModel = async (id: string, disabled: boolean): Promise<void> => {
    setSwitching(id)
    setSwitchMessage(undefined)
    try {
      const response = await fetch(ASTUDIO_SWITCH_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ id, disabled }),
      })
      const value = await response.json().catch(() => undefined) as { ok?: boolean, error?: string } | undefined
      if (!response.ok || value?.ok !== true) throw new Error(value?.error ?? `HTTP ${response.status}`)
      await onReload()
    } catch (failure: unknown) {
      setSwitchMessage(t('switchFailed', { message: failure instanceof Error ? failure.message : String(failure) }))
    } finally {
      setSwitching(undefined)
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
                        <div className={CSS.tableHeader} style={GRID} role="row">
                          <span role="columnheader">{t('modelsColId')}</span>
                          <span role="columnheader">{t('modelsColName')}</span>
                          <span role="columnheader">{t('modelsColContext')}</span>
                          <span role="columnheader">{t('modelsColReasoning')}</span>
                          <span role="columnheader">{t('modelsColImage')}</span>
                          <span role="columnheader">{t('modelsColSwitch')}</span>
                        </div>
                        {models.map(model => renderModelRow(model, t, {
                          busy: switching !== undefined,
                          onToggle: (id, disabled) => void toggleModel(id, disabled),
                        }))}
                      </div>
                    )}
                  {models === undefined ? null : <p className={CSS.hint}>{t('modelsSwitchHint')}</p>}
                  {switchMessage === undefined ? null : <p className={CSS.error}>{switchMessage}</p>}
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


