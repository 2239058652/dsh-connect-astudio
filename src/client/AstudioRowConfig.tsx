/**
 * The `llm-astudio` row page on the Plugins screen: the model switch.
 *
 * DSH 0.2.x only passes an editable form to `plugins.row.config`; the bundle
 * page is read-only. Writes go through `form.mutate`, which fences on the
 * revision the page read and persists into the profile patch.
 */

import { useState } from 'react'
import type { ReactElement } from 'react'
import { CSS } from './card-css.ts'
import { useAstudioStatus } from './use-astudio-status.ts'
import type { Translate } from './use-astudio-status.ts'

/** One path-addressed edit accepted by the settings form. */
type PathOp =
  | { op: 'set'; path: string[]; value: unknown }
  | { op: 'unset'; path: string[] }

/** The slice of `ConfigPageForm` this page uses. */
interface ConfigPageFormLike {
  state: {
    status: 'loading' | 'ready' | 'unavailable'
    value?: Record<string, unknown>
    revision?: number
    writable: boolean
  }
  mutate: (ops: readonly PathOp[], expectedRevision?: number) => Promise<boolean>
}

/** Owner props of `plugins.row.config`. */
export interface AstudioRowConfigProps {
  t: Translate
  form?: ConfigPageFormLike
}

/** The stored disabled-model list, ignoring anything not a non-empty string. */
function idList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((id): id is string => typeof id === 'string' && id !== '')
}

/** The model switch. */
export function AstudioRowConfig({ t, form }: AstudioRowConfigProps): ReactElement {
  const section = form?.state.value ?? {}
  const [modelsMessage, setModelsMessage] = useState<string | undefined>(undefined)
  const [modelsSaving, setModelsSaving] = useState(false)
  const [pending, setPending] = useState<string[] | undefined>(undefined)
  const { status } = useAstudioStatus(t)

  // The switch follows the stored list, not the draft, so a write the Host
  // rejects leaves the checkboxes showing what is actually in effect.
  const stored = idList(section.disabledModels)
  const selected = pending ?? stored
  const models = status.status === 'signed-in' ? (status.models ?? []) : []

  const editable = form !== undefined && form.state.status === 'ready' && form.state.writable

  /**
   * Write the whole list in one mutation.
   *
   * A wholesale set keeps the stored order equal to the check order and
   * produces one revision bump per click.
   */
  const writeModels = async (ids: string[]): Promise<void> => {
    if (form === undefined) return
    setModelsSaving(true)
    setModelsMessage(undefined)
    setPending(ids)
    try {
      const accepted = await form.mutate(
        [ids.length === 0
          ? { op: 'unset', path: ['disabledModels'] }
          : { op: 'set', path: ['disabledModels'], value: ids }],
        form.state.revision,
      )
      setModelsMessage(accepted ? t('modelsSaved') : t('saveFailed'))
      // A rejected write keeps the Host's list, so drop the optimistic copy.
      if (accepted) setPending(undefined)
    } catch {
      setModelsMessage(t('saveFailed'))
      setPending(undefined)
    } finally {
      setModelsSaving(false)
    }
  }

  const toggleModel = (id: string, on: boolean): void => {
    const next = on ? [...selected, id] : selected.filter(item => item !== id)
    void writeModels(next)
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
