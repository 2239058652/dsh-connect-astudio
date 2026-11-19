/**
 * The `llm-astudio` row page on the Plugins screen: the model switch.
 *
 * 禁用清单已经不放在 settings 文档里（见 host 侧 `model-store.ts`），所以这一页
 * 不能再用 `form.mutate` —— 写了也没人读。改走和其它界面同一个开关路由。
 */

import { useState } from 'react'
import type { ReactElement } from 'react'
import { ASTUDIO_SWITCH_PATH } from '../status-paths.ts'
import { CSS } from './card-css.ts'
import { useAstudioStatus } from './use-astudio-status.ts'
import type { Translate } from './use-astudio-status.ts'

/** Owner props of `plugins.row.config`. */
export interface AstudioRowConfigProps {
  t: Translate
}

/** The model switch. */
export function AstudioRowConfig({ t }: AstudioRowConfigProps): ReactElement {
  const [modelsMessage, setModelsMessage] = useState<string | undefined>(undefined)
  const [modelsSaving, setModelsSaving] = useState(false)
  const { status, reload } = useAstudioStatus(t)

  // 开关跟宿主实际存下的那份清单走，写被拒时勾选框不会和真实状态不一致。
  const stored = status.status === 'signed-in' ? (status.blockedModels ?? []) : []
  const selected = [...stored]
  const models = status.status === 'signed-in' ? (status.models ?? []) : []

  const editable = status.status === 'signed-in' && !modelsSaving

  /** 一次点一个模型，成功后重读状态（不做乐观更新）。 */
  const writeModels = async (id: string, disabled: boolean): Promise<void> => {
    setModelsSaving(true)
    setModelsMessage(undefined)
    try {
      const response = await fetch(ASTUDIO_SWITCH_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ id, disabled }),
      })
      const value = (await response.json().catch(() => undefined)) as { ok?: boolean, error?: string } | undefined
      if (!response.ok || value?.ok !== true) throw new Error(value?.error ?? `HTTP ${response.status}`)
      setModelsMessage(t('modelsSaved'))
      await reload()
    } catch {
      // 写失败时勾选框保持宿主真实状态（下面是 reload 的内容，这里不乐观更新）。
      setModelsMessage(t('saveFailed'))
      await reload()
    } finally {
      setModelsSaving(false)
    }
  }

  const toggleModel = (id: string, on: boolean): void => {
    void writeModels(id, !on)
  }

  return (
    <div className={CSS.page}>
      <div className={CSS.section}>
        <h3 className={CSS.heading}>{t('disableModelsHeading')}</h3>
        <p className={CSS.hint}>{t('disableModelsHint')}</p>
        {status.status !== 'signed-in'
          ? <p className={CSS.hint}>{t('rowSignedOut')}</p>
          : models.length === 0
            ? <p className={CSS.hint}>{t('disableModelsEmpty')}</p>
            : (
              <div className={CSS.switchList} role="group" aria-label={t('disableModelsHeading')}>
                {models.map(model => (
                  <label key={model.id} className={CSS.switchRow}>
                    <input
                      type="checkbox"
                      className={CSS.switchBox}
                      checked={!selected.includes(model.id)}
                      disabled={!editable || modelsSaving}
                      onChange={event => toggleModel(model.id, !event.target.checked)}
                    />
                    <span className={CSS.switchLabel}>{model.name}</span>
                    <span className={CSS.switchId}>{model.id}</span>
                  </label>
                ))}
              </div>
            )}
        <div className={CSS.actions}>
          <span className={CSS.hint}>{t('disableModelsCount', { count: selected.length })}</span>
          {modelsMessage === undefined ? null : <span className={CSS.hint}>{modelsMessage}</span>}
        </div>
      </div>
    </div>
  )
}
