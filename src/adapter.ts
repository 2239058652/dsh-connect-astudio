import { createProvider } from '@earendil-works/pi-ai'
import type { Api, AuthContext, CredentialStore, Model, ModelThinkingLevel, Provider, ThinkingLevelMap } from '@earendil-works/pi-ai'
import { openAIResponsesApi } from '@earendil-works/pi-ai/api/openai-responses.lazy'
import { resolveImageAttachmentAccess, resolveRetryPolicy } from '@deepseek-ai/dsh-llm'
import type { AttachmentStore } from '@deepseek-ai/dsh-attachment'
import { PiAiAdapter, type ResolvedPiAiProviderProfile } from '@deepseek-ai/dsh-llm-pi-ai'
import { ASTUDIO_PROVIDER } from './entry-id.ts'
import type { AstudioCatalog } from './catalog.ts'
import type { AstudioModel } from './account.ts'
import type { AstudioShim } from './shim.ts'

export { ASTUDIO_PROVIDER }

const inertAuth: { credentials: CredentialStore; authContext: AuthContext } = {
  credentials: {
    async read() { return undefined },
    async list() { return [] },
    async modify() { throw new Error('AStudio credentials are managed by the plugin sign-in') },
    async delete() {},
  },
  authContext: { async env() { return undefined }, async fileExists() { return false } },
}
const noCost = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } as const

/** Floors for the numbers pi-ai needs and the catalog may omit. */
const DEFAULT_CONTEXT_WINDOW = 128_000
const DEFAULT_MAX_TOKENS = 16_384

/**
 * How the catalog's effort names map onto pi-ai's levels.
 *
 * AStudio's vocabulary is `none` / `low` / `high` / `max`; models that accept
 * only a subset still get the full table so the picker does not lose levels a
 * model happens to omit. `off` maps to `none`, which is the value the gateway
 * actually understands — sending `off` is rejected.
 */
const THINKING: Record<ModelThinkingLevel, string | null> = {
  off: 'none',
  minimal: null,
  low: 'low',
  medium: null,
  high: 'high',
  xhigh: null,
  max: 'max',
}

function modelFields(model: AstudioModel, baseUrl: string): Model<Api> {
  const efforts = model.reasoningEfforts ?? []
  const reasoning = efforts.length > 0
  const thinking: Record<ModelThinkingLevel, string | null> = { ...THINKING }
  // Trim the levels this model does not accept; `none` stays available even for
  // reasoning models, because several of them spend their whole budget on
  // reasoning otherwise and never emit visible text.
  for (const [level, value] of Object.entries(thinking)) {
    if (value !== null && level !== 'off' && !efforts.includes(value)) {
      (thinking as Record<string, string | null>)[level] = null
    }
  }
  return {
    id: model.id,
    name: model.name,
    provider: ASTUDIO_PROVIDER,
    api: 'openai-responses',
    baseUrl,
    input: model.supportsImages === true ? ['text', 'image'] : ['text'],
    reasoning,
    ...reasoning ? { thinkingLevelMap: thinking as ThinkingLevelMap } : {},
    contextWindow: model.contextWindow ?? DEFAULT_CONTEXT_WINDOW,
    maxTokens: model.maxTokens ?? DEFAULT_MAX_TOKENS,
    cost: noCost,
  } as unknown as Model<Api>
}

/** What {@link createAstudioAdapter} hands back. */
export interface AstudioAdapter {
  adapter: PiAiAdapter
  /** Rebuild the adapter's provider snapshot; call after a catalog update. */
  invalidate(): void
}

/** The services the adapter reads at request time. */
export interface AstudioAdapterServices {
  attachments: () => AttachmentStore | undefined
  processPathFromHostPath: ((hostPath: string) => string | undefined) | undefined
}

export function createAstudioAdapter(
  catalog: AstudioCatalog,
  shim: AstudioShim,
  services: AstudioAdapterServices,
): AstudioAdapter {
  const models = (): Model<Api>[] => catalog.current().map(model => modelFields(model, `${shim.baseUrl()}/v1`))
  const base = createProvider({
    id: ASTUDIO_PROVIDER,
    name: 'AStudio',
    models: models(),
    api: openAIResponsesApi(),
    auth: {
      apiKey: {
        name: 'AStudio account (loopback gateway)',
        /**
         * pi-ai treats an `undefined` return here as "this provider is not
         * configured" and ends the stream with PI_AI_ERROR before the gateway is
         * reached, so this must always resolve. The value is the gateway's
         * per-process secret, never the AStudio session or model token.
         */
        resolve({ credential }) {
          const apiKey = credential?.key ?? shim.token()
          return Promise.resolve({ auth: { apiKey }, source: 'AStudio account' })
        },
      },
    },
  })
  const provider: Provider = { ...base, getModels: models }
  // `as unknown as` 与其他手搓 profile 的插件一致：本地 devDependency 的
  // `dsh-llm-pi-ai` 类型较旧，而运行时用的是宿主安装的 0.3.0 副本。0.3.0 的
  // PiAiAdapter 还会读 `maxRequestImages` / `imageOffloadCountQuantum`（宿主
  // 默认 50 / 10），缺了它们图片超量时的卸载逻辑会拿到 undefined。
  const profile = {
    provider: ASTUDIO_PROVIDER,
    displayName: 'AStudio',
    streamIdleTimeoutMs: 1_200_000,
    retryPolicy: resolveRetryPolicy(undefined, 'dsh-connect-astudio retryPolicy'),
    configuredMaxTokens: new Map(),
    modelErrors: new Map(),
    maxRequestImageBytes: 20_971_520,
    requestImagePixelBudget: 4_194_304,
    requestImageMaxBytes: 1_048_576,
    // 手搓 resolved profile、不走宿主 resolveProfiles()：0.2.3 起读的新名字与
    // 预算除数都要自己写。缺 `requestImageBudgetCount` 会让单图上限算成 NaN，
    // 带图请求在附件层抛 `Image request maxImageBytes must be a positive integer.`。
    maxImageBytes: 1_048_576,
    requestImageBudgetCount: 4,
    maxRequestImages: 50,
    imageOffloadCountQuantum: 10,
    piProvider: provider,
  } as unknown as ResolvedPiAiProviderProfile
  let profiles = new Map([[ASTUDIO_PROVIDER, profile]])
  const adapter = new PiAiAdapter({
    profiles: () => profiles,
    auth: inertAuth,
    resolveApiKey: async () => shim.token(),
    resolveAttachments: () => services.attachments(),
    resolveImageAccess: (attachments, ref) => resolveImageAttachmentAccess(
      attachments,
      hostPath => services.processPathFromHostPath?.(hostPath),
      ref,
    ),
  })
  return {
    adapter,
    invalidate() { profiles = new Map([[ASTUDIO_PROVIDER, profile]]) },
  }
}
