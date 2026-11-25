/** Browser half: AStudio sign-in, points and model list on the Plugins page. */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { ASTUDIO_ENTRY_ID, ASTUDIO_PACKAGE } from '../entry-id.ts'
import { AstudioPluginPage } from './AstudioPluginPage.tsx'
import { AstudioRowConfig } from './AstudioRowConfig.tsx'

/**
 * 页组件对外导出：`dsh-connect-hub` 通过 `dsh.client.external` + `require` 复用它。
 * 本插件自己的注册行为不受影响。
 */
export { AstudioPluginPage } from './AstudioPluginPage.tsx'

/** 面板图标对外导出：dsh-connect-hub 的 tab 栏复用。 */
export { ASTUDIO_ICON_DATA_URI } from './astudio-icon.ts'
import { AstudioComposerBadge } from './AstudioComposerBadge.tsx'
import { en, zh } from './locales.ts'
import type { AstudioSettingsKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** AStudio plugin copy. */
    'settings.astudio': AstudioSettingsKey
  }
}

/** Stable browser-plugin name. */
export const name = 'dsh-connect-astudio-client'

/**
 * Client services required by the contributions. The slot declarer is named in
 * the package's `dsh.client.inject` list, so cordis has materialized it before
 * this plugin's fiber starts.
 */
export const inject = ['slots', 'locale']

const LOCALE_NAMESPACE = 'settings.astudio'

/**
 * Register card copy and the three AStudio surfaces.
 *
 * Each registration is wrapped separately: a DSH slot-API change on one
 * surface degrades to a `console.error` instead of throwing into the loader
 * and taking the provider channel down with it.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(LOCALE_NAMESPACE, { zh, en }), 'dsh-connect-astudio: settings copy')
  const t = ctx.locale.bind(LOCALE_NAMESPACE) as (key: AstudioSettingsKey, params?: Record<string, unknown>) => string
  const injected = (): { t: typeof t } => ({ t })

  try {
    // The bundle page: sign-in, points and the model table.
    ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
      name: 'plugins.bundle.config',
      key: ASTUDIO_PACKAGE,
      locale: LOCALE_NAMESPACE,
      inject: injected,
    }, AstudioPluginPage))
  } catch (error: unknown) {
    console.error('[dsh-connect-astudio] bundle configuration page failed to load:', error)
  }

  try {
    // The row page: the model switch, with its own Configure control.
    ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
      name: 'plugins.row.config',
      key: `${ASTUDIO_PACKAGE}#${ASTUDIO_ENTRY_ID}`,
      locale: LOCALE_NAMESPACE,
      inject: injected,
    }, AstudioRowConfig))
  } catch (error: unknown) {
    console.error('[dsh-connect-astudio] row configuration page failed to load:', error)
  }

  try {
    // The composer tool row, immediately left of the model selector: a points
    // icon that appears only while an AStudio model is selected. It fetches
    // nothing until opened, so chatting costs no extra upstream call.
    //
    // `modelDirectories` is resolved optionally: a composition without the model
    // selection UI has no directory to read, and the badge then stays hidden
    // rather than throwing inside the composer.
    ctx.inject(['slots', 'modelDirectories'], scope => {
      const directories = (scope as unknown as {
        modelDirectories?: { directoryFor(id: string): { store: Record<string, unknown> } }
      }).modelDirectories
      scope.slots.inject('conversation.input.right' as never, () => scope.slots.register({
        // Both the slot name and the options are cast: pnpm installs a second
        // copy of `@deepseek-ai/dsh-client-ui-slots` under the conversation
        // package, so its `declare module` augmentation lands on that copy and
        // not on the one this file imports. The host composes one graph at
        // runtime, where the name resolves normally.
        name: 'conversation.input.right' as never,
        id: 'dsh-connect-astudio:points',
        order: 100,
        locale: LOCALE_NAMESPACE,
        inject: () => ({
          ...injected(),
          ...directories === undefined
            ? {}
            : { directoryFor: (sessionId: string) => directories.directoryFor(sessionId).store },
        }),
      } as never, AstudioComposerBadge as never))
    })
  } catch (error: unknown) {
    console.error('[dsh-connect-astudio] composer points badge failed to load:', error)
  }
}
