/** Full configuration page contributed to the bundle's Plugins-page entry. */

import type { ReactElement } from 'react'
import { CSS } from './card-css.ts'
import { AstudioAccountPanel } from './AstudioAccountPanel.tsx'
import { useAstudioStatus } from './use-astudio-status.ts'
import type { Translate } from './use-astudio-status.ts'

/** Owner props of `plugins.bundle.config`; the page draws title and icon. */
export interface AstudioPluginPageProps {
  t: Translate
}

/** Account, points and model table, with the page supplying the chrome. */
export function AstudioPluginPage({ t }: AstudioPluginPageProps): ReactElement {
  const { status, busy, refresh } = useAstudioStatus(t, { pollMs: 60_000 })
  const disabled = status.status === 'signed-in' ? (status.blockedModels?.length ?? 0) : 0
  return (
    <div className={CSS.page}>
      <p className={CSS.text}>{t('intro')}</p>
      <div className={CSS.callout}>
        <div className={CSS.calloutHead}>
          <span className={CSS.calloutTitle}>{t('modelsSwitchTitle')}</span>
          {disabled === 0
            ? null
            : <span className={CSS.calloutCount}>{t('disableModelsCount', { count: disabled })}</span>}
        </div>
        <p className={CSS.calloutText}>{t('modelsSwitchWhere')}</p>
      </div>
      <AstudioAccountPanel
        t={t}
        status={status}
        busy={busy}
        onRefresh={() => void refresh(true)}
        // A fresh sign-in or sign-out is a credential change, so the status has
        // to be re-read with the refresh flag rather than answered from memory.
        onCredentialChanged={() => void refresh(true)}
      />
    </div>
  )
}
