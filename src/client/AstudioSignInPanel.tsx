/**
 * Sign-in panel: WeChat QR, or a pasted cookie pair.
 *
 * The host mints the QR image and polls WeChat SSO; this component only asks
 * for a ticket, polls the host's copy of the ticket, and reports the result.
 * No session or key material reaches the browser.
 *
 * The paste path exists for accounts that sign in by phone code instead of
 * WeChat: that flow is gated by a Geetest challenge the plugin cannot solve, so
 * the user signs in in a browser and hands over the resulting cookie pair.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { ASTUDIO_PASTE_PATH, ASTUDIO_QR_POLL_PATH, ASTUDIO_QR_START_PATH } from '../status-paths.ts'
import type { AstudioQrStart, AstudioWebAccount } from '../status-paths.ts'
import type { Translate } from './use-astudio-status.ts'
import { CSS } from './card-css.ts'

interface StartReply extends Partial<AstudioQrStart> {
  ok?: boolean
  error?: string
}

/** One answer from the host's poll route. */
interface PollReply {
  status?: string
  accountId?: string
  nickname?: string
  accounts?: AstudioWebAccount[]
  error?: string
}

/** How often the panel asks the host about the current ticket. */
const POLL_MS = 2_000

type Phase = 'idle' | 'starting' | 'waiting' | 'select' | 'expired' | 'failed'

async function getJson(path: string): Promise<Record<string, unknown>> {
  const response = await fetch(path, {
    headers: { accept: 'application/json' },
    credentials: 'same-origin',
  })
  const value = await response.json().catch(() => undefined) as Record<string, unknown> | undefined
  if (value === undefined) throw new Error(`HTTP ${response.status}`)
  if (!response.ok) {
    const message = typeof value.error === 'string' ? value.error : `HTTP ${response.status}`
    throw new Error(message)
  }
  return value
}

/** Props for {@link AstudioSignInPanel}. */
export interface AstudioSignInPanelProps {
  t: Translate
  /** Called after a successful sign-in so the caller can re-read the status. */
  onSignedIn: (account?: string) => void
}

export function AstudioSignInPanel({ t, onSignedIn }: AstudioSignInPanelProps): ReactElement {
  const [phase, setPhase] = useState<Phase>('idle')
  const [ticket, setTicket] = useState<AstudioQrStart | undefined>(undefined)
  const [accounts, setAccounts] = useState<AstudioWebAccount[]>([])
  const [error, setError] = useState<string | undefined>(undefined)
  const [cookie, setCookie] = useState('')
  const [pasting, setPasting] = useState(false)
  const [pasteError, setPasteError] = useState<string | undefined>(undefined)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const start = useCallback(async (): Promise<void> => {
    setPhase('starting')
    setError(undefined)
    setAccounts([])
    try {
      const reply = await getJson(ASTUDIO_QR_START_PATH) as unknown as StartReply
      if (reply.ok !== true || typeof reply.fd !== 'string' || typeof reply.image !== 'string') {
        throw new Error(reply.error ?? 'no ticket')
      }
      if (!mounted.current) return
      setTicket({ fd: reply.fd, image: reply.image, expiresAtMs: Number(reply.expiresAtMs ?? 0) })
      setPhase('waiting')
    } catch (failure: unknown) {
      if (!mounted.current) return
      setError(t('signInFailed', { message: failure instanceof Error ? failure.message : String(failure) }))
      setPhase('failed')
    }
  }, [t])

  const apply = useCallback((reply: PollReply): void => {
    switch (reply.status) {
      case 'pending':
        return
      case 'select-account':
        setAccounts(Array.isArray(reply.accounts) ? reply.accounts : [])
        setPhase('select')
        return
      case 'authenticated':
        onSignedIn(typeof reply.nickname === 'string' ? reply.nickname : reply.accountId)
        setPhase('idle')
        setTicket(undefined)
        return
      case 'expired':
        setPhase('expired')
        setTicket(undefined)
        return
      case 'unbound':
        setError(t('signInUnbound'))
        setPhase('failed')
        return
      case 'no-credential':
        setError(t('signInNoCredential'))
        setPhase('failed')
        return
      default:
        setError(t('signInUnavailable'))
        setPhase('failed')
    }
  }, [onSignedIn, t])

  const poll = useCallback(async (fd: string, accountId?: string): Promise<void> => {
    const query = new URLSearchParams({ fd })
    if (accountId !== undefined && accountId !== '') query.set('accountId', accountId)
    try {
      const reply = await getJson(`${ASTUDIO_QR_POLL_PATH}?${query.toString()}`) as unknown as PollReply
      if (mounted.current) apply(reply)
    } catch (failure: unknown) {
      if (!mounted.current) return
      setError(t('signInFailed', { message: failure instanceof Error ? failure.message : String(failure) }))
      setPhase('failed')
    }
  }, [apply, t])

  // Poll only while a ticket is in flight; a selection or a finished sign-in
  // must not keep asking SSO.
  useEffect(() => {
    if (phase !== 'waiting' || ticket === undefined) return
    const timer = window.setInterval(() => { void poll(ticket.fd) }, POLL_MS)
    return () => { window.clearInterval(timer) }
  }, [phase, poll, ticket])

  const paste = useCallback(async (): Promise<void> => {
    const value = cookie.trim()
    if (value === '') return
    setPasting(true)
    setPasteError(undefined)
    try {
      const response = await fetch(ASTUDIO_PASTE_PATH, {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ cookie: value }),
      })
      const reply = await response.json().catch(() => undefined) as
        | { ok?: boolean, accountId?: string, nickname?: string, error?: string }
        | undefined
      if (!response.ok || reply?.ok !== true) {
        throw new Error(reply?.error ?? `HTTP ${response.status}`)
      }
      setCookie('')
      onSignedIn(typeof reply.nickname === 'string' ? reply.nickname : reply.accountId)
    } catch (failure: unknown) {
      if (!mounted.current) return
      const message = failure instanceof Error ? failure.message : String(failure)
      setPasteError(message === 'cookie-missing-fields' ? t('pasteMissingFields') : t('signInFailed', { message }))
    } finally {
      if (mounted.current) setPasting(false)
    }
  }, [cookie, onSignedIn, t])

  return (
    <div className={CSS.section}>
      <h3 className={CSS.heading}>{t('signInHeading')}</h3>
      <p className={CSS.hint}>{t('signInHint')}</p>
      {ticket === undefined
        ? null
        : (
          <div className={CSS.row}>
            <img src={ticket.image} alt="WeChat sign-in QR code" width={180} height={180} />
          </div>
        )}
      {phase === 'starting' ? <p className={CSS.hint}>{t('signInStarting')}</p> : null}
      {phase === 'waiting' ? <p className={CSS.hint}>{t('signInWaiting')}</p> : null}
      {phase === 'select'
        ? (
          <>
            <p className={CSS.text}>{t('signInSelectAccount')}</p>
            <div className={CSS.actions}>
              {accounts.map(account => (
                <Button
                  key={account.accountId}
                  variant="outline"
                  size="sm"
                  onClick={() => { if (ticket !== undefined) void poll(ticket.fd, account.accountId) }}
                >
                  {account.username ?? account.accountId}
                </Button>
              ))}
            </div>
          </>
        )
        : null}
      {phase === 'expired' ? <p className={CSS.hint}>{t('signInExpired')}</p> : null}
      {phase === 'idle' || phase === 'expired' || phase === 'failed'
        ? (
          <div className={CSS.actions}>
            <Button variant="primary" size="sm" onClick={() => void start()}>
              {phase === 'idle' ? t('signInHeading') : t('signInRetry')}
            </Button>
          </div>
        )
        : null}
      {error === undefined ? null : <p className={CSS.error}>{error}</p>}

      <div className={CSS.section}>
        <h3 className={CSS.heading}>{t('pasteHeading')}</h3>
        <p className={CSS.hint}>{t('pasteHint')}</p>
        <div className={CSS.field}>
          <label className={CSS.fieldLabel} htmlFor="dlc-paste-cookie">{t('pasteLabel')}</label>
          <input
            id="dlc-paste-cookie"
            className={CSS.input}
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="ssoSessionId=…; account_id=…"
            value={cookie}
            disabled={pasting}
            onChange={event => { setCookie(event.target.value) }}
          />
        </div>
        <div className={CSS.actions}>
          <Button
            variant="outline"
            size="sm"
            disabled={pasting || cookie.trim() === ''}
            onClick={() => void paste()}
          >
            {pasting ? t('pasteBusy') : t('pasteSubmit')}
          </Button>
        </div>
        {pasteError === undefined ? null : <p className={CSS.error}>{pasteError}</p>}
      </div>
    </div>
  )
}
