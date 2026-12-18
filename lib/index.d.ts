import Schema from "@deepseek-ai/schemastery";
import { PiAiAdapter } from "@deepseek-ai/dsh-llm-pi-ai";
import { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { Context } from "@deepseek-ai/cordis";
import { AttachmentStore } from "@deepseek-ai/dsh-attachment";

//#region src/entry-id.d.ts
/**
 * Identity shared by the host and browser halves.
 *
 * `ASTUDIO_ENTRY_ID` is the cordis patch entry id in `cordis.patch.yml`, which
 * also becomes the settings namespace in DSH 0.2.x. The browser half keys the
 * Plugins-page card by it, so changing the patch id without changing this
 * constant silently unhooks the page.
 */
/** Package name, used as the bundle key on the Plugins page. */
declare const ASTUDIO_PACKAGE = "dsh-connect-astudio";
/** Profile entry id declared by `cordis.patch.yml`. */
declare const ASTUDIO_ENTRY_ID = "llm-astudio";
/** LLM provider route registered with `ctx.llm`. */
declare const ASTUDIO_PROVIDER = "astudio";
//#endregion
//#region src/session.d.ts
/**
 * Persist the AStudio account session next to the user's other DSH state.
 *
 * Two credentials are stored:
 *
 * - `ssoSessionId` + `accountId` — the pair the account API and the WeChat QR
 *   flow speak; everything account-shaped (points, models, daily reward) uses
 *   them.
 * - `modelBearerToken` — the JWT `POST auth/bearer-token` issues for inference.
 *   It is what the desktop app writes as `experimental_bearer_token`, and it
 *   authenticates `POST /model-gateway/v1/responses`.
 *
 * The file lives under `$DSH_HOME` (default `~/.dsh`), holds nothing else, and
 * is written owner-only where the platform honours a mode.
 *
 * @module dsh-connect-astudio/session
 */
/** Overrides the state directory; a test and a non-standard install use it. */
declare const ASTUDIO_STATE_DIR_ENV = "ASTUDIO_STATE_DIR";
/** What gets persisted: the session plus who it belongs to. */
interface StoredAstudioSession {
  ssoSessionId: string;
  accountId: string;
  /** Inference JWT; absent until the first refresh succeeds. */
  modelBearerToken?: string;
  /** Epoch ms the JWT stops being valid, decoded from its own `exp`. */
  modelTokenExpiresAt?: number;
  nickname?: string;
  savedAt?: string;
}
/** Absolute path of the session file. */
declare function astudioSessionPath(): string;
/**
 * Read the stored session, or `undefined` when none was ever saved.
 *
 * A corrupt or unreadable file reads as "not signed in" rather than throwing:
 * losing the session must degrade to the sign-in form, never break startup.
 */
declare function readAstudioSession(path?: string): Promise<StoredAstudioSession | undefined>;
/**
 * Store the session, or delete the file when `undefined` is passed.
 *
 * Returns `false` when the write failed — a read-only home, a sandbox denial —
 * so the caller can tell the user the sign-in lasts only this process.
 */
declare function writeAstudioSession(session: StoredAstudioSession | undefined, path?: string): Promise<boolean>;
//#endregion
//#region src/status-paths.d.ts
/** Node-free constants and types shared by the Host and browser halves. */
/** Plugin-owned status endpoint consumed by its browser half. */
declare const ASTUDIO_STATUS_PATH = "/plugins/dsh-connect-astudio/status";
/** WeChat QR sign-in: mint a ticket and its QR image. */
declare const ASTUDIO_QR_START_PATH = "/plugins/dsh-connect-astudio/qr/start";
/** WeChat QR sign-in: read a ticket's scan state. */
declare const ASTUDIO_QR_POLL_PATH = "/plugins/dsh-connect-astudio/qr/poll";
/** Adopt a session from a pasted cookie pair (phone-code sign-in without WeChat). */
declare const ASTUDIO_PASTE_PATH = "/plugins/dsh-connect-astudio/session/paste";
/** Drop the stored session. */
declare const ASTUDIO_LOGOUT_PATH = "/plugins/dsh-connect-astudio/logout";
/** Show or hide one model in DSH's picker, from the card's own table. */
declare const ASTUDIO_SWITCH_PATH = "/plugins/dsh-connect-astudio/models/switch";
/** Collect today's daily-login points. */
declare const ASTUDIO_CLAIM_PATH = "/plugins/dsh-connect-astudio/claim";
/** The account's two disconnected point pools, as AStudio's own UI splits them. */
interface AstudioWebPoints {
  /** 通用积分 — `totalBalance` upstream. */
  general: number;
  /** 星火积分 — `sparkTotalBalance` upstream; only spark models spend it. */
  spark: number;
  /** ISO timestamp of the reading, so the card can show staleness. */
  updatedAt?: string;
  /** Upstream's next expiry instant for the activity pool, when reported. */
  expiresAt?: string;
}
/** One model as the account reports it. */
interface AstudioWebModel {
  /** Wire slug sent to the gateway, e.g. `xopdsv4flash0731in`. */
  id: string;
  /** The catalog's display name, e.g. `DeepSeek-V4-Flash`. */
  name: string;
  /** Context window in tokens, when the catalog states one. */
  contextWindow?: number;
  /** Reasoning efforts the model accepts, in catalog order. */
  reasoningEfforts?: readonly string[];
  /** True when the model accepts images. */
  image?: boolean;
  /** True when the user switched this model off; the provider never serves it. */
  disabled?: boolean;
}
/** The JSON document the plugin card renders. */
type AstudioWebStatus = {
  status: 'signed-out';
} | {
  status: 'signed-in'; /** Account id the session belongs to. */
  account?: string; /** WeChat nickname when the scan carried one. */
  nickname?: string; /** How many models the plugin is currently serving. */
  modelCount: number; /** Every model the account can reach. */
  models?: AstudioWebModel[]; /** Ids the user switched off. */
  blockedModels?: string[];
  points?: AstudioWebPoints;
  pointsError?: string; /** The account's daily-login reward, when the plan has one. */
  daily?: {
    enabled: boolean;
    points: number;
  }; /** The day the daily reward was last collected (Beijing date). */
  reward?: {
    day: string;
    claimedAt?: string;
    gained?: number;
  }; /** Today's traffic through this plugin, counted from gateway usage figures. */
  todayUsage?: {
    calls: number;
    inputTokens: number;
    outputTokens: number;
  };
} | {
  status: 'error';
  message: string;
};
/** One account bound to the scanning WeChat identity, as the panel lists it. */
interface AstudioWebAccount {
  accountId: string;
  username?: string;
}
/** A minted QR ticket; `image` is a `data:` URL produced host-side. */
interface AstudioQrStart {
  fd: string;
  image: string;
  expiresAtMs: number;
}
/** What one poll of a ticket answered. */
type AstudioQrPoll = {
  status: 'pending';
} | {
  status: 'expired';
} | {
  status: 'unavailable';
} | {
  status: 'unbound';
} | {
  status: 'no-credential';
} | {
  status: 'select-account';
  accounts: AstudioWebAccount[];
} | {
  status: 'authenticated';
  accountId: string;
  nickname?: string;
};
//#endregion
//#region src/account.d.ts
/** Account API root. */
declare const ASTUDIO_ACCOUNT_BASE = "https://agent.xfyun.cn/xingchen-studio/";
/** SSO root that serves the WeChat QR flow. */
declare const ASTUDIO_SSO_BASE = "https://sso.xfyun.cn/";
/**
 * Origin of the desktop backend: model catalog and inference gateway.
 *
 * AStudio 3.8.5 moved the `astronCodeApiUrl` here; the old
 * `astronstudio-api-volces-prod.xf-yun.com` survives only as the app's legacy
 * migration constant and already answers slowly (multi-second DNS).
 */
declare const ASTUDIO_BACKEND_ORIGIN = "https://astudio-api.xf-yun.com";
/** The model catalog the desktop app reads. */
declare const ASTUDIO_CATALOG_URL = "https://astudio-api.xf-yun.com/api/v1/model-manager/models";
/** The inference gateway. */
declare const ASTUDIO_GATEWAY_URL = "https://astudio-api.xf-yun.com/model-gateway/v1";
/** One model the gateway serves. */
interface AstudioModel {
  /** Wire slug, e.g. `xopdsv4flash0731in`. */
  id: string;
  /** The catalog's display name, e.g. `DeepSeek-V4-Flash`. */
  name: string;
  /** Context window in tokens, when the catalog states one. */
  contextWindow?: number;
  /** Output ceiling in tokens, when the catalog states one. */
  maxTokens?: number;
  /** Reasoning efforts the model accepts (`none`, `low`, `high`, `max`). */
  reasoningEfforts?: readonly string[];
  /** The effort the app uses when none is chosen. */
  defaultReasoningEffort?: string;
  /** Whether the model accepts images. */
  supportsImages?: boolean;
}
/** A session the account API refused. */
declare class AstudioSessionRejected extends Error {
  constructor(message: string);
}
/** The `exp` claim of a JWT, in epoch ms, or undefined when unreadable. */
declare function jwtExpiresAt(token: string): number | undefined;
/**
 * Mint the inference JWT from the web session.
 *
 * This is the desktop app's own call: it returns the `modelBearerToken` that
 * `config.toml` stores as `experimental_bearer_token`. The token is
 * account-scoped, not per-model, and stays valid for months — refreshing it is
 * only needed after an explicit expiry or a sign-in change.
 *
 * @throws {AstudioSessionRejected} when the session no longer works, so the
 *   card can offer the QR form again.
 */
declare function fetchModelBearerToken(session: StoredAstudioSession): Promise<string>;
/** Parse the desktop catalog into the models this plugin serves. */
declare function parseCatalog(payload: unknown): AstudioModel[];
/** What one poll of a ticket answered, with the account when it finished. */
type QrPollResult = {
  status: 'pending';
} | {
  status: 'unexpired-unavailable';
} | {
  status: 'unbound';
} | {
  status: 'select-account';
  accounts: AstudioWebAccount[];
} | {
  status: 'authenticated';
  session: StoredAstudioSession;
};
/** What a pasted cookie string yielded. */
interface AstudioPastedSession {
  ssoSessionId: string;
  accountId: string;
}
/**
 * Pull a session out of whatever the user pasted.
 *
 * Accepts a whole `Cookie:` header, the console's `authorization` value
 * (`ssoSessionId=…; account_id=…`), the two lines copied out of DevTools'
 * application pane, or a URL segment left in the address bar after sign-in
 * (`…?ssoSessionId=…&account_id=…`). Anything else is rejected rather than
 * guessed at: an incomplete pair would only fail later, at the token call.
 *
 * @returns the pair, or `undefined` when either half is missing or malformed.
 */
declare function parsePastedSession(input: string): AstudioPastedSession | undefined;
/**
 * Turn a pasted cookie pair into a working session.
 *
 * `/auth/bearer-token` doubles as the proof: a session the account API accepts
 * is one whose JWT it will mint, so a stale paste fails here instead of on the
 * first conversation.
 *
 * @throws {AstudioSessionRejected} when the account API refuses the pair.
 */
declare function sessionFromPasted(pasted: AstudioPastedSession, nickname?: string): Promise<StoredAstudioSession>;
//#endregion
//#region src/catalog.d.ts
declare class AstudioCatalog {
  private discovered;
  private served;
  private blocked;
  /** Models DSH can actually call: the ones the user has not disabled. */
  current(): readonly AstudioModel[];
  /** Everything the account lists, for the card's table. */
  all(): readonly AstudioModel[];
  /** The catalog row for one wire slug. */
  entry(id: string): AstudioModel | undefined;
  count(): number;
  blockedIds(): readonly string[];
  /** Apply the user's disabled-model list; the filter survives a refresh. */
  setBlocked(ids: readonly string[]): void;
  /**
   * Replace the discovered list with a successful read.
   *
   * An empty list is not accepted: "the account answered with nothing" is a
   * response failure, not a decision to serve nothing, and keeping the previous
   * list is less misleading than emptying the picker over one bad reply.
   */
  accept(models: readonly AstudioModel[]): void;
  /** Forget everything — no session means nothing can be served. */
  clear(): void;
  /** The browser-safe projection of the list. */
  publicModels(): AstudioWebModel[];
  private recompute;
}
//#endregion
//#region src/shim.d.ts
interface AstudioShim {
  ready: Promise<void>;
  baseUrl(): string;
  token(): string;
  close(): Promise<void>;
}
interface AstudioShimOptions {
  catalog: AstudioCatalog;
  /** Resolves the account's model JWT; throws when signed out. */
  credential: () => Promise<string>;
  logger?: {
    warn(...args: unknown[]): void;
  };
  /** Reported once per completed request, from the stream's final `usage`. */
  onUsage?: (usage: {
    input?: number;
    output?: number;
  }) => void;
}
/**
 * Follow one Responses event stream and remember its token counters.
 *
 * The transport splits frames at arbitrary byte offsets, so frames are
 * reassembled line by line and parsed as JSON rather than matched as text. The
 * returned function reports what was seen; it is called once the stream ends.
 */
declare function observeUsage(stream: Readable): () => {
  input?: number;
  output?: number;
};
declare function createAstudioShim(options: AstudioShimOptions): AstudioShim;
//#endregion
//#region src/adapter.d.ts
/** What {@link createAstudioAdapter} hands back. */
interface AstudioAdapter {
  adapter: PiAiAdapter;
  /** Rebuild the adapter's provider snapshot; call after a catalog update. */
  invalidate(): void;
}
/** The services the adapter reads at request time. */
interface AstudioAdapterServices {
  attachments: () => AttachmentStore | undefined;
  processPathFromHostPath: ((hostPath: string) => string | undefined) | undefined;
}
declare function createAstudioAdapter(catalog: AstudioCatalog, shim: AstudioShim, services: AstudioAdapterServices): AstudioAdapter;
//#endregion
//#region src/loopback.d.ts
/**
 * Shared loopback gates for the plugin's local HTTP surfaces: the credential
 * shim and the same-origin web-status route. Both are only ever meant to be
 * addressed through the machine's loopback interface.
 *
 * @module dsh-connect-astudio/loopback
 */
/**
 * A `Host` header value names loopback. A DNS-rebinding page (an attacker
 * domain re-resolved to 127.0.0.1) still sends its own domain in `Host`, so
 * this check drops those before any routing happens.
 */
declare function loopbackHost(value: string | undefined): boolean;
/**
 * A browser-sent `Origin` must be loopback. Non-browser clients (the OpenAI
 * client pi-ai drives) send no `Origin` at all and pass.
 */
declare function loopbackOrigin(value: string | undefined): boolean;
//#endregion
//#region src/login-route.d.ts
/** What the route needs from the plugin. */
interface AstudioLoginRouteOptions {
  start: () => Promise<AstudioQrStart | undefined>;
  poll: (fd: string, accountId?: string) => Promise<QrPollResult>;
  /** Adopt a pasted cookie pair; rejects with a message the page can show. */
  paste: (input: string) => Promise<{
    accountId: string;
    nickname?: string;
  }>;
  logout: () => Promise<void>;
}
/** The sign-in routes' handlers, extracted so tests can mount them bare. */
declare function astudioLoginHandlers(deps: AstudioLoginRouteOptions): {
  start: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  poll: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  paste: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  logout: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
};
/** Mount the sign-in routes on an optional webServer context. */
declare function registerAstudioLoginRoutes(ctx: Context, deps: AstudioLoginRouteOptions): void;
//#endregion
//#region src/web-status.d.ts
/** Constructor dependencies. */
interface AstudioStatusRouteOptions {
  /** Current sign-in state; `undefined` means signed out. */
  credential: () => Promise<StoredAstudioSession | undefined>;
  /** Live points reading, or `undefined` when there is nothing to show. */
  points: (force: boolean) => Promise<AstudioWebPoints | undefined>;
  /** How many models the plugin currently serves. */
  modelCount: () => number;
  /** Every model the account can reach, for the card's table. */
  models?: () => AstudioWebModel[];
  /** Ids the user switched off. */
  blockedModels?: () => readonly string[];
  /**
   * Turn one model on or off and answer the resulting disabled list.
   *
   * The bundle page has no settings form of its own in DSH 0.2.x, so the switch
   * lives behind this route instead; omitting it hides the switches.
   */
  switchModel?: (id: string, disabled: boolean) => Promise<readonly string[]>;
  /** Every model id the account lists, for validating a switch request. */
  knownModel?: (id: string) => boolean;
  /** Re-pull the catalog and drop the memoized points reading. */
  refresh?: () => Promise<void>;
  /** The account's daily-login reward, when its plan has one. */
  daily?: () => Promise<{
    enabled: boolean;
    points: number;
  } | undefined>;
  /** Today's traffic counters through this plugin, when it has any. */
  usage?: () => Promise<{
    calls: number;
    inputTokens: number;
    outputTokens: number;
  } | undefined>;
  /** The day the daily reward was last collected, for the card's claim state. */
  reward?: () => Promise<{
    day: string;
    claimedAt?: string;
    gained?: number;
  } | undefined>;
}
/** Assemble the card's status document. */
declare function astudioWebStatus(deps: AstudioStatusRouteOptions, force?: boolean): Promise<AstudioWebStatus>;
/** The status route's request handler, extracted so tests can mount it bare. */
declare function astudioStatusHandler(deps: AstudioStatusRouteOptions): (req: IncomingMessage, res: ServerResponse) => Promise<void>;
/** Mount the GET status route on an optional webServer context. */
declare function registerAstudioStatusRoute(ctx: Context, deps: AstudioStatusRouteOptions): void;
/**
 * The model switch's request handler.
 *
 * A switch is a settings write, not an upstream call: it only changes which
 * rows the provider exposes, so it costs no points and needs no session refresh.
 */
declare function astudioSwitchHandler(deps: AstudioStatusRouteOptions): (req: IncomingMessage, res: ServerResponse) => Promise<void>;
//#endregion
//#region src/index.d.ts
declare const name = "llm-astudio";
declare const inject: string[];
/**
 * Runtime config schema. cordis resolves a loader entry's config through this
 * schema before calling `apply`.
 *
 * `disabledModels` is deprecated: the list lives in `.astudio-models.json` (see
 * `AstudioModelStore`) so a profile rewrite cannot silently drop it. The field
 * stays only as the once-only migration source.
 */
declare const Config: Schema<Schemastery.ObjectS<NoInfer<{
  disabledModels: Schema<NoInfer<string[]>, NoInfer<string[]>, "volatile">;
}>>, Schemastery.ObjectT<NoInfer<{
  disabledModels: Schema<NoInfer<string[]>, NoInfer<string[]>, "volatile">;
}>>, "plain">;
/** One config field: a plain value, or a reference the loader commits into. */
type Field<T> = T | {
  get(): T;
} | undefined;
/** Config as seen inside {@link apply}. */
interface ConfigShape {
  disabledModels?: Field<string[]>;
}
declare function apply(ctx: Context, config?: ConfigShape): void;
//#endregion
export { ASTUDIO_ACCOUNT_BASE, ASTUDIO_BACKEND_ORIGIN, ASTUDIO_CATALOG_URL, ASTUDIO_CLAIM_PATH, ASTUDIO_ENTRY_ID, ASTUDIO_GATEWAY_URL, ASTUDIO_LOGOUT_PATH, ASTUDIO_PACKAGE, ASTUDIO_PASTE_PATH, ASTUDIO_PROVIDER, ASTUDIO_QR_POLL_PATH, ASTUDIO_QR_START_PATH, ASTUDIO_SSO_BASE, ASTUDIO_STATE_DIR_ENV, ASTUDIO_STATUS_PATH, ASTUDIO_SWITCH_PATH, type AstudioAdapter, AstudioCatalog, type AstudioLoginRouteOptions, type AstudioModel, type AstudioPastedSession, type AstudioQrPoll, type AstudioQrStart, AstudioSessionRejected, type AstudioShim, type AstudioShimOptions, type AstudioStatusRouteOptions, type AstudioWebModel, type AstudioWebPoints, type AstudioWebStatus, Config, ConfigShape, type StoredAstudioSession, apply, astudioLoginHandlers, astudioSessionPath, astudioStatusHandler, astudioSwitchHandler, astudioWebStatus, createAstudioAdapter, createAstudioShim, fetchModelBearerToken, inject, jwtExpiresAt, loopbackHost, loopbackOrigin, name, observeUsage, parseCatalog, parsePastedSession, readAstudioSession, registerAstudioLoginRoutes, registerAstudioStatusRoute, sessionFromPasted, writeAstudioSession };