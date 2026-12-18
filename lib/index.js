import Schema from "@deepseek-ai/schemastery";
import { readFileSync } from "node:fs";
import { chmod, mkdir, readFile, rename, rm, unlink, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createProvider } from "@earendil-works/pi-ai";
import { openAIResponsesApi } from "@earendil-works/pi-ai/api/openai-responses.lazy";
import { resolveImageAttachmentAccess, resolveRetryPolicy } from "@deepseek-ai/dsh-llm";
import { PiAiAdapter } from "@deepseek-ai/dsh-llm-pi-ai";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { StringDecoder } from "node:string_decoder";
//#region src/catalog.ts
var AstudioCatalog = class {
	discovered = [];
	served = [];
	blocked = [];
	/** Models DSH can actually call: the ones the user has not disabled. */
	current() {
		return this.served;
	}
	/** Everything the account lists, for the card's table. */
	all() {
		return this.discovered;
	}
	/** The catalog row for one wire slug. */
	entry(id) {
		return this.discovered.find((model) => model.id === id);
	}
	count() {
		return this.served.length;
	}
	blockedIds() {
		return this.blocked;
	}
	/** Apply the user's disabled-model list; the filter survives a refresh. */
	setBlocked(ids) {
		this.blocked = [...ids];
		this.recompute();
	}
	/**
	* Replace the discovered list with a successful read.
	*
	* An empty list is not accepted: "the account answered with nothing" is a
	* response failure, not a decision to serve nothing, and keeping the previous
	* list is less misleading than emptying the picker over one bad reply.
	*/
	accept(models) {
		if (models.length === 0) return;
		this.discovered = [...models];
		this.recompute();
	}
	/** Forget everything — no session means nothing can be served. */
	clear() {
		this.discovered = [];
		this.recompute();
	}
	/** The browser-safe projection of the list. */
	publicModels() {
		return this.discovered.map((model) => ({
			id: model.id,
			name: model.name,
			...model.contextWindow === void 0 ? {} : { contextWindow: model.contextWindow },
			...model.reasoningEfforts === void 0 ? {} : { reasoningEfforts: [...model.reasoningEfforts] },
			...model.supportsImages === true ? { image: true } : {}
		}));
	}
	recompute() {
		this.served = this.discovered.filter((model) => !this.blocked.includes(model.id));
	}
};
//#endregion
//#region src/model-store.ts
/**
* 模型禁用清单的落盘文件。
*
* **不放进 DSH 的 settings 文档**：那份文档的生命周期不由插件控制。实测
* `cordis.patch.yml` 被整体重写过一次，整条 entry 连同 `disabledModels` 一起消失，
* 插件于是按 schema 默认值挂载 —— 默认是空数组，语义正好是「全部启用」，
* 用户配好的禁用就这么静默没了，没有任何提示。
*
* 语义与之前一致：**空数组 = 全部启用**。
*
* @module dsh-connect-astudio/model-store
*/
/** DSH 数据目录（`$DSH_HOME`，缺省 `~/.dsh`）。 */
function dshDataDir(home) {
	const configured = home ?? process.env.DSH_HOME;
	if (configured !== void 0 && configured.trim() !== "") return configured.trim();
	return join(homedir(), ".dsh");
}
/** 模型禁用清单文件。 */
function astudioModelsPath(home) {
	return join(dshDataDir(home), ".astudio-models.json");
}
/** 原子写一个 JSON 文件（0600）。 */
async function writeJsonAtomic(path, value) {
	await mkdir(dirname(path), { recursive: true });
	const body = JSON.stringify(value, null, 2);
	const tmp = `${path}.${process.pid}-${Math.random().toString(36).slice(2, 10)}.tmp`;
	try {
		await writeFile(tmp, body, { mode: 384 });
		await rename(tmp, path);
	} catch {
		await unlink(tmp).catch(() => {});
		await writeFile(path, body, { mode: 384 });
	}
}
/** 去掉非字符串与空串，并按首次出现顺序去重。 */
function sanitize(ids) {
	if (!Array.isArray(ids)) return [];
	return [...new Set(ids.filter((id) => typeof id === "string" && id !== ""))];
}
/**
* 模型禁用清单（黑名单）。
*
* `blocked()` 必须同步返回：目录是同步读的，换成异步会让 provider 注册后的
* 第一次选择器查询拿到空清单（= 全部启用），禁用形同虚设。
*/
var AstudioModelStore = class {
	path;
	/** 内存副本，`blocked()` 的同步来源。 */
	cached = [];
	loaded = false;
	/**
	* 文件是否存在过。
	*
	* 迁移判断只能看这个、不能看「清单是不是空的」：用户把模型全部重新启用后
	* 清单也是空的，按清单判断会让旧配置里的禁用下次启动又搬回来。
	*/
	found = false;
	/** 写盘串行：卡片连点开关会并发 save，共用一条队列才不会被后写覆盖。 */
	writeChain = Promise.resolve();
	constructor(path) {
		this.path = path;
	}
	/**
	* 同步版 load()。
	*
	* **必须在 apply() 里就调用**：卡片的路由在同一时刻注册，shim 却可能再过几百
	* 毫秒才 ready。这中间用户点一下开关，界面拿到的是空清单（全部启用语义），
	* 算出的「下一份清单」会把磁盘上已有的值整份覆盖掉。
	*/
	loadSync() {
		if (this.loaded) return this.cached;
		let next;
		let found = false;
		try {
			next = sanitize(JSON.parse(readFileSync(this.path, "utf8")).disabledModels);
			found = true;
		} catch {
			next = [];
		}
		this.cached = next;
		this.loaded = true;
		this.found = found;
		return this.cached;
	}
	/** 读一次盘填进内存。启动时调一次即可，之后再调是幂等的。 */
	async load() {
		if (this.loaded) return this.cached;
		let next;
		let found = false;
		try {
			next = sanitize(JSON.parse(await readFile(this.path, "utf8")).disabledModels);
			found = true;
		} catch {
			next = [];
		}
		if (!this.loaded) {
			this.cached = next;
			this.loaded = true;
			this.found = found;
		}
		return this.cached;
	}
	/** 清单文件是否已经存在（决定要不要跑一次性迁移）。 */
	hasFile() {
		return this.found;
	}
	/** 内存里的当前禁用清单（同步，给目录过滤用）。 */
	blocked() {
		return this.cached;
	}
	/** 写清单：先更新内存（下一次目录快照就生效），再落盘。 */
	async save(ids) {
		const next = sanitize(ids);
		this.cached = next;
		this.loaded = true;
		this.found = true;
		const body = {
			version: 1,
			disabledModels: next
		};
		const run = this.writeChain.then(() => writeJsonAtomic(this.path, body), () => writeJsonAtomic(this.path, body));
		this.writeChain = run.then(() => void 0, () => void 0);
		await run;
	}
};
//#endregion
//#region src/entry-id.ts
/**
* Identity shared by the host and browser halves.
*
* `ASTUDIO_ENTRY_ID` is the cordis patch entry id in `cordis.patch.yml`, which
* also becomes the settings namespace in DSH 0.2.x. The browser half keys the
* Plugins-page card by it, so changing the patch id without changing this
* constant silently unhooks the page.
*/
/** Package name, used as the bundle key on the Plugins page. */
const ASTUDIO_PACKAGE = "dsh-connect-astudio";
/** Profile entry id declared by `cordis.patch.yml`. */
const ASTUDIO_ENTRY_ID = "llm-astudio";
/** LLM provider route registered with `ctx.llm`. */
const ASTUDIO_PROVIDER = "astudio";
//#endregion
//#region src/adapter.ts
const inertAuth = {
	credentials: {
		async read() {},
		async list() {
			return [];
		},
		async modify() {
			throw new Error("AStudio credentials are managed by the plugin sign-in");
		},
		async delete() {}
	},
	authContext: {
		async env() {},
		async fileExists() {
			return false;
		}
	}
};
const noCost = {
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0
};
/** Floors for the numbers pi-ai needs and the catalog may omit. */
const DEFAULT_CONTEXT_WINDOW = 128e3;
const DEFAULT_MAX_TOKENS = 16384;
/**
* How the catalog's effort names map onto pi-ai's levels.
*
* AStudio's vocabulary is `none` / `low` / `high` / `max`; models that accept
* only a subset still get the full table so the picker does not lose levels a
* model happens to omit. `off` maps to `none`, which is the value the gateway
* actually understands — sending `off` is rejected.
*/
const THINKING = {
	off: "none",
	minimal: null,
	low: "low",
	medium: null,
	high: "high",
	xhigh: null,
	max: "max"
};
function modelFields(model, baseUrl) {
	const efforts = model.reasoningEfforts ?? [];
	const reasoning = efforts.length > 0;
	const thinking = { ...THINKING };
	for (const [level, value] of Object.entries(thinking)) if (value !== null && level !== "off" && !efforts.includes(value)) thinking[level] = null;
	return {
		id: model.id,
		name: model.name,
		provider: ASTUDIO_PROVIDER,
		api: "openai-responses",
		baseUrl,
		input: model.supportsImages === true ? ["text", "image"] : ["text"],
		reasoning,
		...reasoning ? { thinkingLevelMap: thinking } : {},
		contextWindow: model.contextWindow ?? DEFAULT_CONTEXT_WINDOW,
		maxTokens: model.maxTokens ?? DEFAULT_MAX_TOKENS,
		cost: noCost
	};
}
function createAstudioAdapter(catalog, shim, services) {
	const models = () => catalog.current().map((model) => modelFields(model, `${shim.baseUrl()}/v1`));
	const provider = {
		...createProvider({
			id: ASTUDIO_PROVIDER,
			name: "AStudio",
			models: models(),
			api: openAIResponsesApi(),
			auth: { apiKey: {
				name: "AStudio account (loopback gateway)",
				/**
				* pi-ai treats an `undefined` return here as "this provider is not
				* configured" and ends the stream with PI_AI_ERROR before the gateway is
				* reached, so this must always resolve. The value is the gateway's
				* per-process secret, never the AStudio session or model token.
				*/
				resolve({ credential }) {
					const apiKey = credential?.key ?? shim.token();
					return Promise.resolve({
						auth: { apiKey },
						source: "AStudio account"
					});
				}
			} }
		}),
		getModels: models
	};
	const profile = {
		provider: ASTUDIO_PROVIDER,
		displayName: "AStudio",
		streamIdleTimeoutMs: 12e5,
		retryPolicy: resolveRetryPolicy(void 0, "dsh-connect-astudio retryPolicy"),
		configuredMaxTokens: /* @__PURE__ */ new Map(),
		modelErrors: /* @__PURE__ */ new Map(),
		maxRequestImageBytes: 20971520,
		requestImagePixelBudget: 4194304,
		requestImageMaxBytes: 1048576,
		maxImageBytes: 1048576,
		requestImageBudgetCount: 4,
		maxRequestImages: 50,
		imageOffloadCountQuantum: 10,
		piProvider: provider
	};
	let profiles = /* @__PURE__ */ new Map([[ASTUDIO_PROVIDER, profile]]);
	return {
		adapter: new PiAiAdapter({
			profiles: () => profiles,
			auth: inertAuth,
			resolveApiKey: async () => shim.token(),
			resolveAttachments: () => services.attachments(),
			resolveImageAccess: (attachments, ref) => resolveImageAttachmentAccess(attachments, (hostPath) => services.processPathFromHostPath?.(hostPath), ref)
		}),
		invalidate() {
			profiles = /* @__PURE__ */ new Map([[ASTUDIO_PROVIDER, profile]]);
		}
	};
}
//#endregion
//#region src/account.ts
/**
* AStudio's account API and its inference gateway.
*
* Two credential layers, both issued from the same web session:
*
* - `ssoSessionId` + `account_id` — the pair the account API speaks: points,
*   plan, the daily reward, and the model catalog. Also what the WeChat QR flow
*   produces.
* - `modelBearerToken` — a JWT minted by `POST auth/bearer-token`. It is the
*   desktop app's `experimental_bearer_token` and the only thing the inference
*   gateway accepts.
*
* Inference goes to `…/model-gateway/v1/responses` (OpenAI's Responses API).
* That path is not the `maas-api` one the per-model `api_key` rows point at:
* those rows describe a different product surface and their keys are refused by
* the gateway's model group, so nothing here uses them.
*
* @module dsh-connect-astudio/account
*/
/** Account API root. */
const ASTUDIO_ACCOUNT_BASE = "https://agent.xfyun.cn/xingchen-studio/";
/** SSO root that serves the WeChat QR flow. */
const ASTUDIO_SSO_BASE = "https://sso.xfyun.cn/";
/**
* Origin of the desktop backend: model catalog and inference gateway.
*
* AStudio 3.8.5 moved the `astronCodeApiUrl` here; the old
* `astronstudio-api-volces-prod.xf-yun.com` survives only as the app's legacy
* migration constant and already answers slowly (multi-second DNS).
*/
const ASTUDIO_BACKEND_ORIGIN = "https://astudio-api.xf-yun.com";
/** The model catalog the desktop app reads. */
const ASTUDIO_CATALOG_URL = `${ASTUDIO_BACKEND_ORIGIN}/api/v1/model-manager/models`;
/** The inference gateway. */
const ASTUDIO_GATEWAY_URL = `${ASTUDIO_BACKEND_ORIGIN}/model-gateway/v1`;
/** The console origin, used for the referer the account API expects. */
const CONSOLE_ORIGIN = "https://agent.xfyun.cn";
/** Per-call ceiling; every account call here is a small JSON request. */
const DEFAULT_TIMEOUT_MS = 15e3;
/** `code` value for "this session is no longer accepted". */
const CODE_SESSION_INVALID = 8e4;
/** Upstream code for "nobody has scanned yet". */
const CODE_PENDING = -1;
/** A QR is a few tens of kilobytes; refuse anything wildly larger. */
const MAX_IMAGE_BYTES = 512 * 1024;
/** Ticket shape, as AStudio's own bundle defines it. */
const FD_PATTERN = /^[A-Za-z0-9]{8}$/u;
/**
* Characters the ticket is drawn from — not base64: the alphabet drops the
* visually ambiguous `I`, `l`, `0`, `1`, `o`, `O`.
*/
const FD_ALPHABET = "ABCDEFGHJKMNPQRSTWXYZabcdefhijkmnprstwxyz2345678";
/** A session the account API refused. */
var AstudioSessionRejected = class extends Error {
	constructor(message) {
		super(message);
		this.name = "AstudioSessionRejected";
	}
};
/** A refusal carried by an account envelope, if any. */
function envelopeCode(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return void 0;
	const code = value.code;
	const parsed = typeof code === "number" ? code : typeof code === "string" ? Number(code) : NaN;
	return Number.isFinite(parsed) ? parsed : void 0;
}
function envelopeData(value) {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return void 0;
	return value.data;
}
/** A non-blank trimmed string, or undefined. */
function text$1(value) {
	return typeof value === "string" && value.trim() !== "" ? value.trim() : void 0;
}
/** A positive number, or undefined. */
function positive(value) {
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : void 0;
}
/** The cookie string the account API takes, in AStudio's own spelling. */
function accountCookie(session) {
	return [
		`ssoSessionId=${session.ssoSessionId}`,
		`sso_sessionid=${session.ssoSessionId}`,
		`account_id=${session.accountId}`,
		`token=${session.ssoSessionId}`
	].join("; ");
}
/**
* Headers for an account call.
*
* Both the cookie and the console's pseudo-cookie `authorization` header are
* sent: the live endpoints accept either, and sending both is what the console
* itself does once it has a session.
*/
function accountHeaders(session) {
	const clientType = studioClientType();
	return {
		accept: "application/json, text/plain, */*",
		authorization: `ssoSessionId=${session.ssoSessionId}; account_id=${session.accountId}`,
		cookie: accountCookie(session),
		clientType,
		studioVersion: ASTUDIO_STUDIO_VERSION,
		clientVersion: ASTUDIO_CLIENT_VERSION,
		"x-client-type": clientType
	};
}
/**
* AStudio desktop client version the account API must be told.
*
* AStudio 3.8.5 derives this from the app's own package version
* (`version.split('-')[0]`), and sends it as `studioVersion` / `clientVersion`
* on every iFlytek-domain request. Keep it in step with the installed client.
*/
const ASTUDIO_STUDIO_VERSION = "3.8.5";
/** Companion version header the app sends on every iFlytek domain. */
const ASTUDIO_CLIENT_VERSION = "3.8.5";
/** `clientType` the account API expects per platform: Windows 21, macOS 22. */
function studioClientType() {
	return process.platform === "win32" ? "21" : "22";
}
/**
* Headers the desktop client sends on account calls.
*
* The daily-reward endpoints read these *by name* (`clientType`,
* `studioVersion`, `clientVersion` — camelCase, unlike the web console's
* lowercase `clienttype`), and `init-app` silently answers HTTP 200 without the
* headers while doing nothing, so they are not optional.
*/
function studioHeaders(session) {
	const clientType = studioClientType();
	return {
		accept: "application/json, text/plain, */*",
		cookie: accountCookie(session),
		ui: session.accountId,
		clientType,
		studioVersion: ASTUDIO_STUDIO_VERSION,
		clientVersion: ASTUDIO_CLIENT_VERSION,
		"x-client-type": clientType,
		referer: `${CONSOLE_ORIGIN}/`
	};
}
/** Read one JSON answer, mapping transport failures onto `undefined`. */
async function readJson(url, init, timeoutMs = DEFAULT_TIMEOUT_MS) {
	try {
		const response = await fetch(url, {
			...init,
			signal: AbortSignal.timeout(timeoutMs)
		});
		if (!response.ok) return void 0;
		return await response.json();
	} catch {
		return;
	}
}
/** The `exp` claim of a JWT, in epoch ms, or undefined when unreadable. */
function jwtExpiresAt(token) {
	const payload = token.split(".")[1];
	if (payload === void 0) return void 0;
	try {
		const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
		const exp = Number(decoded.exp);
		return Number.isFinite(exp) && exp > 0 ? exp * 1e3 : void 0;
	} catch {
		return;
	}
}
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
async function fetchModelBearerToken(session) {
	const clientType = studioClientType();
	const payload = await readJson(new URL("auth/bearer-token", ASTUDIO_ACCOUNT_BASE).toString(), {
		method: "POST",
		headers: {
			accept: "application/json",
			cookie: accountCookie(session),
			clientType,
			studioVersion: ASTUDIO_STUDIO_VERSION,
			clientVersion: ASTUDIO_CLIENT_VERSION,
			"x-client-type": clientType
		}
	});
	if (payload === void 0) throw new Error("AStudio did not answer the token request");
	const code = envelopeCode(payload);
	if (code === CODE_SESSION_INVALID) throw new AstudioSessionRejected("AStudio session expired");
	if (code !== 0) throw new Error(`AStudio refused the model token (code ${String(code)})`);
	const data = envelopeData(payload);
	const token = typeof data === "object" && data !== null && !Array.isArray(data) ? text$1(data.modelBearerToken) : void 0;
	if (token === void 0) throw new Error("AStudio returned no model token");
	return token;
}
/** Parse the desktop catalog into the models this plugin serves. */
function parseCatalog(payload) {
	const data = envelopeData(payload);
	if (typeof data !== "object" || data === null || Array.isArray(data)) return [];
	const rows = data.models;
	if (!Array.isArray(rows)) return [];
	const models = [];
	for (const entry of rows) {
		if (typeof entry !== "object" || entry === null || Array.isArray(entry)) continue;
		const row = entry;
		const id = text$1(row.slug);
		if (id === void 0) continue;
		if (row.visibility === "hide" || row.visibility === "none") continue;
		if (row.supported_in_api === false) continue;
		const levels = Array.isArray(row.supported_reasoning_levels) ? row.supported_reasoning_levels.map((level) => typeof level === "object" && level !== null ? text$1(level.effort) : void 0).filter((level) => level !== void 0) : [];
		const images = (Array.isArray(row.input_modalities) ? row.input_modalities.filter((m) => typeof m === "string") : []).includes("image");
		const defaultEffort = text$1(row.default_reasoning_level);
		models.push({
			id,
			name: text$1(row.display_name) ?? id,
			...positive(row.context_window) === void 0 ? {} : { contextWindow: positive(row.context_window) },
			...positive(row.max_output_tokens) === void 0 ? {} : { maxTokens: positive(row.max_output_tokens) },
			...levels.length === 0 ? {} : { reasoningEfforts: levels },
			...defaultEffort === void 0 ? {} : { defaultReasoningEffort: defaultEffort },
			...images ? { supportsImages: true } : {}
		});
	}
	return models;
}
/**
* The account's official model catalog.
*
* Read from the desktop backend (not the web console): it is the list the app's
* own picker renders, it states real context windows, and — unlike the console's
* `bot/models/configs` rows — its slugs are exactly what the gateway accepts.
*
* The `clientType` / `studioVersion` / `clientVersion` triple is load-bearing:
* AStudio 3.8.5 sends all three on this request, and without them the backend
* answers the reduced model set it serves to unknown clients.
*
* @throws {AstudioSessionRejected} when the token is refused.
*/
async function fetchCatalog(modelBearerToken) {
	const payload = await readJson(ASTUDIO_CATALOG_URL, {
		method: "GET",
		headers: {
			accept: "application/json",
			authorization: `Bearer ${modelBearerToken}`,
			clientType: studioClientType(),
			studioVersion: ASTUDIO_STUDIO_VERSION,
			clientVersion: ASTUDIO_CLIENT_VERSION
		}
	});
	if (payload === void 0) throw new Error("AStudio catalog did not answer");
	if (envelopeCode(payload) === 401) throw new AstudioSessionRejected("AStudio model token expired");
	return parseCatalog(payload);
}
/** The account's two point pools. */
async function fetchPoints(session) {
	const payload = await readJson(new URL("points/balance", ASTUDIO_ACCOUNT_BASE).toString(), {
		method: "GET",
		headers: accountHeaders(session)
	});
	if (payload === void 0) throw new Error("AStudio points API did not answer");
	const code = envelopeCode(payload);
	if (code === CODE_SESSION_INVALID) throw new AstudioSessionRejected("AStudio session expired");
	if (code !== 0) throw new Error(`AStudio refused the points reading (code ${String(code)})`);
	const data = envelopeData(payload);
	if (typeof data !== "object" || data === null || Array.isArray(data)) throw new Error("AStudio points carried no data");
	const record = data;
	const number = (value) => {
		const parsed = Number(value);
		return Number.isFinite(parsed) ? parsed : 0;
	};
	const expiresAt = text$1(record.activityNextExpireTime);
	return {
		general: number(record.totalBalance),
		spark: number(record.sparkTotalBalance),
		updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
		...expiresAt === void 0 ? {} : { expiresAt }
	};
}
/** Read whether this account has a daily-login reward and how big it is. */
async function fetchDailyPlan(session) {
	const payload = await readJson(new URL("membership/plan-config", ASTUDIO_ACCOUNT_BASE).toString(), {
		method: "GET",
		headers: accountHeaders(session)
	});
	if (payload === void 0 || envelopeCode(payload) !== 0) return void 0;
	const data = envelopeData(payload);
	if (typeof data !== "object" || data === null || Array.isArray(data)) return void 0;
	const record = data;
	const enabled = record.dailyLoginEnabled === true;
	const first = (Array.isArray(record.plans) ? record.plans : []).find((plan) => typeof plan === "object" && plan !== null);
	const points = Number(first?.dailyLoginPoints);
	return {
		enabled,
		points: Number.isFinite(points) ? points : 0
	};
}
/** The pending popups the account API lists. */
async function fetchPending(session) {
	const payload = await readJson(new URL("client-popups/pending", ASTUDIO_ACCOUNT_BASE).toString(), {
		method: "GET",
		headers: studioHeaders(session)
	});
	const code = envelopeCode(payload);
	if (code === CODE_SESSION_INVALID) throw new AstudioSessionRejected("AStudio session expired");
	if (payload === void 0 || code !== 0) return [];
	const data = envelopeData(payload);
	if (!Array.isArray(data)) return [];
	const popups = [];
	for (const entry of data) {
		if (typeof entry !== "object" || entry === null || Array.isArray(entry)) continue;
		const row = entry;
		const popupId = Number(row.popupId);
		const instanceKey = typeof row.instanceKey === "string" ? row.instanceKey : "";
		if (!Number.isSafeInteger(popupId) || popupId <= 0 || instanceKey === "") continue;
		const componentType = typeof row.componentType === "string" ? row.componentType : void 0;
		const popupCode = typeof row.popupCode === "string" ? row.popupCode : void 0;
		popups.push({
			popupId,
			instanceKey,
			...componentType === void 0 ? {} : { componentType },
			...popupCode === void 0 ? {} : { popupCode }
		});
	}
	return popups;
}
/**
* Collect the account's daily-login reward.
*
* The desktop app's own sequence, in full: `init-app` is what makes the server
* settle today's reward (without it `client-popups/pending` is empty all day),
* then the reward popup is closed with `complete`. The credit lands on or
* before `complete`; the amount is read as the balance delta because the popup
* payload carries no figure.
*/
async function claimDailyReward(session) {
	const before = await fetchPoints(session).catch(() => void 0);
	const headers = studioHeaders(session);
	if (envelopeCode(await readJson(new URL("tenant-app/v2/init-app", "https://agent.xfyun.cn/xingchen-studio/").toString(), {
		method: "POST",
		headers
	})) === CODE_SESSION_INVALID) throw new AstudioSessionRejected("AStudio session expired");
	const reward = (await fetchPending(session)).find((popup) => popup.componentType === "DAILY_REWARD_DIALOG" || (popup.popupCode ?? "").includes("DAILY_LOGIN_REWARD"));
	let claimed = false;
	if (reward !== void 0) claimed = envelopeCode(await readJson(new URL("client-popups/complete", ASTUDIO_ACCOUNT_BASE).toString(), {
		method: "POST",
		headers: {
			...headers,
			"content-type": "application/json"
		},
		body: JSON.stringify({
			popupId: reward.popupId,
			instanceKey: reward.instanceKey
		})
	})) === 0;
	if (claimed) await new Promise((resolve) => setTimeout(resolve, 800));
	const points = await fetchPoints(session);
	const gained = claimed && before !== void 0 ? Math.max(0, points.general - before.general) : 0;
	return {
		claimed,
		gained,
		points
	};
}
/** Mint a ticket handle from AStudio's own alphabet. */
function createWechatFd() {
	const bytes = randomBytes(8);
	return Array.from(bytes, (byte) => FD_ALPHABET[byte % 48]).join("");
}
/** Shape-check a ticket that came from the browser. */
function isTicket(value) {
	return FD_PATTERN.test(value);
}
/** Build one SSO URL with the ticket attached. */
function ssoUrl(pathname, fd) {
	const url = new URL(pathname, ASTUDIO_SSO_BASE);
	url.searchParams.set("fd", fd);
	return url.toString();
}
/**
* Parse the scan answer.
*
* An entry carries `uid`/`ssoSessionId` directly, or a `ssoUrl` pointing at
* `/login/setcookies` with both as query parameters. An entry with neither is
* dropped rather than guessed at.
*/
function parseWechatScan(data) {
	if (typeof data !== "object" || data === null || Array.isArray(data)) return { accounts: [] };
	const record = data;
	const avatar = text$1(record.headimgurl);
	const raw = Array.isArray(record.infoList) ? record.infoList : [];
	const accounts = [];
	const ssoOrigin = new URL(ASTUDIO_SSO_BASE).origin;
	for (const entry of raw) {
		if (typeof entry !== "object" || entry === null) continue;
		const row = entry;
		let accountId = text$1(row.uid) ?? "";
		let ssoSessionId = text$1(row.ssoSessionId) ?? "";
		const ssoLink = text$1(row.ssoUrl);
		if ((accountId === "" || ssoSessionId === "") && ssoLink !== void 0) try {
			const parsed = new URL(ssoLink);
			if (parsed.origin === ssoOrigin && parsed.pathname.replace(/\/+$/u, "") === "/login/setcookies") {
				accountId = accountId || (parsed.searchParams.get("account_id")?.trim() ?? "");
				ssoSessionId = ssoSessionId || (parsed.searchParams.get("ssoSessionId")?.trim() ?? "");
			}
		} catch {}
		if (accountId === "" || ssoSessionId === "") continue;
		const username = text$1(row.username);
		accounts.push({
			accountId,
			ssoSessionId,
			...username === void 0 ? {} : { username }
		});
	}
	return {
		accounts,
		...avatar === void 0 ? {} : { avatar }
	};
}
/** Mint a ticket and fetch its QR image as a data URL. */
async function startQr(timeoutMs = DEFAULT_TIMEOUT_MS) {
	const fd = createWechatFd();
	const payload = await readJson(ssoUrl("SSOService/wx/scanlogin/qrcode", fd), {
		method: "GET",
		headers: {
			accept: "application/json",
			"x-requested-with": "XMLHttpRequest"
		}
	}, timeoutMs);
	if (payload === void 0 || envelopeCode(payload) !== 0) return void 0;
	const imageUrl = text$1(envelopeData(payload));
	if (imageUrl === void 0) return void 0;
	try {
		const parsed = new URL(imageUrl);
		if (parsed.protocol !== "https:" || parsed.hostname !== "mp.weixin.qq.com") return void 0;
		const response = await fetch(imageUrl, { signal: AbortSignal.timeout(timeoutMs) });
		if (!response.ok) return void 0;
		const bytes = Buffer.from(await response.arrayBuffer());
		if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return void 0;
		const type = response.headers.get("content-type")?.split(";")[0]?.trim() || "image/jpeg";
		if (!type.startsWith("image/")) return void 0;
		return {
			fd,
			image: `data:${type};base64,${bytes.toString("base64")}`,
			expiresAtMs: Date.now() + 6e4
		};
	} catch {
		return;
	}
}
/** `ssoSessionId` is a UUID; this is the only shape the SSO issues. */
const SSO_SESSION_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
/** `account_id` is a plain decimal account number. */
const ACCOUNT_ID_PATTERN = /^[1-9][0-9]{0,18}$/u;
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
function parsePastedSession(input) {
	const read = (names) => {
		for (const name of names) {
			const found = new RegExp(`(?:^|[^A-Za-z0-9_-])${name}\\s*[=:]\\s*"?([^;\\s"&]+)`, "iu").exec(input) ?? new RegExp(`(?:^|[^A-Za-z0-9_-])${name}\\s+"?([^;\\s"&]+)`, "iu").exec(input);
			if (found?.[1] !== void 0 && found[1].trim() !== "") return found[1].trim();
		}
	};
	const ssoSessionId = read(["ssoSessionId", "sso_sessionid"]);
	const accountId = read(["account_id", "accountId"]);
	if (ssoSessionId === void 0 || accountId === void 0) return void 0;
	if (!SSO_SESSION_PATTERN.test(ssoSessionId)) return void 0;
	if (!ACCOUNT_ID_PATTERN.test(accountId)) return void 0;
	return {
		ssoSessionId,
		accountId
	};
}
/**
* Turn a pasted cookie pair into a working session.
*
* `/auth/bearer-token` doubles as the proof: a session the account API accepts
* is one whose JWT it will mint, so a stale paste fails here instead of on the
* first conversation.
*
* @throws {AstudioSessionRejected} when the account API refuses the pair.
*/
async function sessionFromPasted(pasted, nickname) {
	const base = {
		ssoSessionId: pasted.ssoSessionId,
		accountId: pasted.accountId,
		...nickname === void 0 || nickname.trim() === "" ? {} : { nickname: nickname.trim() }
	};
	const token = await fetchModelBearerToken(base);
	const expiresAt = jwtExpiresAt(token);
	return {
		...base,
		modelBearerToken: token,
		...expiresAt === void 0 ? {} : { modelTokenExpiresAt: expiresAt }
	};
}
/**
* Read a ticket's scan state once.
*
* A single scan can carry several accounts (one WeChat identity, several
* AStudio accounts), so the caller passes back the `accountId` it picked and
* this re-reads the ticket — the SSO keeps answering with the list while the
* ticket lives.
*/
async function pollQr(fd, accountId, timeoutMs = DEFAULT_TIMEOUT_MS) {
	if (!isTicket(fd)) return { status: "unexpired-unavailable" };
	const payload = await readJson(ssoUrl("SSOService/wx/scanlogin/uids", fd), {
		method: "GET",
		headers: {
			accept: "application/json",
			"x-requested-with": "XMLHttpRequest"
		}
	}, timeoutMs);
	if (payload === void 0) return { status: "unexpired-unavailable" };
	const code = envelopeCode(payload);
	if (code === CODE_PENDING) return { status: "pending" };
	if (code !== 0) return { status: "unexpired-unavailable" };
	const scan = parseWechatScan(envelopeData(payload));
	if (scan.accounts.length === 0) return { status: "unbound" };
	if (scan.accounts.length > 1 && accountId === void 0) return {
		status: "select-account",
		accounts: scan.accounts.map((account) => ({
			accountId: account.accountId,
			...account.username === void 0 ? {} : { username: account.username }
		}))
	};
	const chosen = accountId === void 0 ? scan.accounts[0] : scan.accounts.find((account) => account.accountId === accountId);
	if (chosen === void 0) return { status: "unbound" };
	const session = {
		ssoSessionId: chosen.ssoSessionId,
		accountId: chosen.accountId,
		...chosen.username === void 0 ? {} : { nickname: chosen.username }
	};
	const token = await fetchModelBearerToken(session);
	const expiresAt = jwtExpiresAt(token);
	return {
		status: "authenticated",
		session: {
			...session,
			modelBearerToken: token,
			...expiresAt === void 0 ? {} : { modelTokenExpiresAt: expiresAt }
		}
	};
}
//#endregion
//#region src/loopback.ts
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
function loopbackHost(value) {
	if (value === void 0) return false;
	const bare = value.trim().toLowerCase().replace(/^\[|\]$/gu, "").replace(/:\d+$/u, "");
	return bare === "127.0.0.1" || bare === "localhost" || bare === "::1";
}
/**
* A browser-sent `Origin` must be loopback. Non-browser clients (the OpenAI
* client pi-ai drives) send no `Origin` at all and pass.
*/
function loopbackOrigin(value) {
	if (value === void 0 || value.trim() === "") return true;
	try {
		const url = new URL(value);
		return loopbackHost(url.host) && (url.protocol === "http:" || url.protocol === "https:");
	} catch {
		return false;
	}
}
//#endregion
//#region src/shim.ts
/**
* A credential-protected loopback gateway in front of AStudio's Responses API.
*
* DSH/pi-ai speaks the Responses protocol itself, so this layer forwards the
* body nearly verbatim; what it adds is the credential (the account's model JWT
* never enters the adapter or the browser) and a few shape corrections the
* gateway needs.
*
* @module dsh-connect-astudio/shim
*/
const REQUEST_BODY_LIMIT = 64 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 1200 * 1e3;
function json$2(res, status, value) {
	const body = JSON.stringify(value);
	res.writeHead(status, {
		"Content-Type": "application/json",
		"Content-Length": Buffer.byteLength(body)
	});
	res.end(body);
}
function authorized(req, secret) {
	const bearer = /^Bearer\s+(.+)$/iu.exec(req.headers.authorization ?? "")?.[1];
	if (bearer === void 0) return false;
	const a = Buffer.from(bearer);
	const b = Buffer.from(secret);
	return a.length === b.length && timingSafeEqual(a, b);
}
function isJson(req) {
	const type = req.headers["content-type"];
	return typeof type === "string" && type.trim().toLowerCase().startsWith("application/json");
}
async function readBody(req) {
	const chunks = [];
	let length = 0;
	for await (const chunk of req) {
		const buffer = Buffer.from(chunk);
		length += buffer.length;
		if (length > REQUEST_BODY_LIMIT) throw new Error("request body too large");
		chunks.push(buffer);
	}
	return Buffer.concat(chunks).toString("utf8");
}
/** Strip anything key-shaped before an upstream error reaches the browser. */
function safeMessage$2(value) {
	return value.replace(/[A-Za-z0-9_-]{24,}/gu, "[redacted]").slice(0, 400);
}
/**
* A single SSE line beyond this length is dropped instead of buffered.
*
* The `data:` payload sits on one line, so a runaway frame is a runaway line.
* The counter it would have carried is not worth unbounded memory.
*/
const SSE_LINE_LIMIT = 8 * 1024 * 1024;
/**
* One non-negative integer counter.
*
* Only a number or a decimal string counts: `Number(null)` and `Number('')` are
* both 0, which would record a reading the gateway never sent.
*/
function counter(value) {
	if (typeof value !== "number" && typeof value !== "string") return void 0;
	if (typeof value === "string" && !/^\d+$/u.test(value.trim())) return void 0;
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : void 0;
}
/**
* The token counters one Responses event carries, when it carries any.
*
* Read by field name rather than by scraping the object text: the usage object
* nests `input_tokens_details` / `output_tokens_details` inside itself, so a
* regex that stops at the first `}` terminates early and never reaches
* `output_tokens` — which is exactly how this counter read zero for every call.
*/
function usageCounters(event) {
	if (typeof event !== "object" || event === null || Array.isArray(event)) return void 0;
	const record = event;
	const nested = record.response;
	const owners = typeof nested === "object" && nested !== null && !Array.isArray(nested) ? [nested, record] : [record];
	for (const owner of owners) {
		const usage = owner.usage;
		if (typeof usage !== "object" || usage === null || Array.isArray(usage)) continue;
		const counters = usage;
		const input = counter(counters.input_tokens);
		const output = counter(counters.output_tokens);
		if (input === void 0 && output === void 0) continue;
		return {
			...input === void 0 ? {} : { input },
			...output === void 0 ? {} : { output }
		};
	}
}
/**
* Follow one Responses event stream and remember its token counters.
*
* The transport splits frames at arbitrary byte offsets, so frames are
* reassembled line by line and parsed as JSON rather than matched as text. The
* returned function reports what was seen; it is called once the stream ends.
*/
function observeUsage(stream) {
	const usage = {};
	const decoder = new StringDecoder("utf8");
	/** Characters of the current, unterminated line. */
	let line = "";
	/** Set while discarding the remainder of an oversized line. */
	let dropping = false;
	/** The `data:` fields of the frame being assembled. */
	let data = [];
	const finishFrame = () => {
		const payload = data.join("\n");
		data = [];
		if (payload === "" || payload === "[DONE]") return;
		let event;
		try {
			event = JSON.parse(payload);
		} catch {
			return;
		}
		const found = usageCounters(event);
		if (found === void 0) return;
		if (found.input !== void 0) usage.input = found.input;
		if (found.output !== void 0) usage.output = found.output;
	};
	stream.on("data", (chunk) => {
		let text = decoder.write(chunk);
		while (text !== "") {
			const breakAt = text.indexOf("\n");
			if (breakAt === -1) {
				if (!dropping) {
					line += text;
					if (line.length > SSE_LINE_LIMIT) {
						dropping = true;
						line = "";
						data = [];
					}
				}
				return;
			}
			const piece = text.slice(0, breakAt);
			text = text.slice(breakAt + 1);
			if (dropping) {
				dropping = false;
				continue;
			}
			const complete = `${line}${piece}`.replace(/\r$/u, "");
			line = "";
			if (complete === "") {
				finishFrame();
				continue;
			}
			if (complete.startsWith("data:")) data.push(complete.slice(5).replace(/^ /u, ""));
		}
	});
	stream.on("end", () => {
		if (dropping) return;
		const tail = `${line}${decoder.end()}`.replace(/\r$/u, "");
		line = "";
		if (tail.startsWith("data:")) data.push(tail.slice(5).replace(/^ /u, ""));
		if (data.length > 0) finishFrame();
	});
	return () => ({ ...usage });
}
function createAstudioShim(options) {
	const secret = randomBytes(32).toString("base64url");
	const server = createServer((req, res) => {
		handle(req, res);
	});
	const ready = new Promise((resolve, reject) => {
		server.once("listening", resolve);
		server.once("error", reject);
	});
	server.listen(0, "127.0.0.1");
	const baseUrl = () => {
		const address = server.address();
		if (address === null || typeof address === "string") throw new Error("AStudio gateway is not listening");
		return `http://127.0.0.1:${address.port}`;
	};
	async function handle(req, res) {
		if (!loopbackHost(req.headers.host)) return json$2(res, 403, { error: { message: "loopback host required" } });
		if (!loopbackOrigin(req.headers.origin)) return json$2(res, 403, { error: { message: "loopback origin required" } });
		if (!authorized(req, secret)) return json$2(res, 401, { error: { message: "invalid gateway credential" } });
		const url = req.url ?? "/";
		if (req.method === "GET" && url.startsWith("/healthz")) return json$2(res, 200, { ok: true });
		if (req.method === "GET" && url.startsWith("/v1/models")) return json$2(res, 200, {
			object: "list",
			data: options.catalog.current().map((model) => ({
				id: model.id,
				object: "model",
				created: 0,
				owned_by: "astudio"
			}))
		});
		if (req.method !== "POST" || !url.startsWith("/v1/responses")) return json$2(res, 404, { error: { message: "not found" } });
		if (!isJson(req)) return json$2(res, 415, { error: { message: "Content-Type must be application/json" } });
		const controller = new AbortController();
		res.on("close", () => {
			if (!res.writableEnded) controller.abort();
		});
		const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]);
		try {
			const body = await readBody(req);
			const credential = await options.credential();
			const clientType = studioClientType();
			const headerSessionId = req.headers["session-id"];
			const sessionId = (Array.isArray(headerSessionId) ? headerSessionId[0] : headerSessionId)?.trim() || randomUUID();
			const response = await fetch(`${ASTUDIO_GATEWAY_URL}/responses`, {
				method: "POST",
				headers: {
					accept: "text/event-stream",
					"content-type": "application/json",
					authorization: `Bearer ${credential}`,
					clientType,
					studioVersion: ASTUDIO_STUDIO_VERSION,
					clientVersion: ASTUDIO_CLIENT_VERSION,
					"session-id": sessionId
				},
				body,
				signal
			});
			if (!response.ok) {
				const detail = safeMessage$2(await response.text().catch(() => ""));
				return json$2(res, 502, { error: { message: `AStudio gateway rejected the request (HTTP ${response.status})${detail === "" ? "" : `: ${detail}`}` } });
			}
			res.writeHead(200, {
				"Content-Type": "text/event-stream",
				"Cache-Control": "no-cache",
				Connection: "keep-alive",
				"X-Accel-Buffering": "no"
			});
			if (response.body === null) {
				res.end("data: [DONE]\n\n");
				return;
			}
			const stream = Readable.fromWeb(response.body);
			const reported = observeUsage(stream);
			let settled = false;
			const settle = () => {
				if (settled) return;
				settled = true;
				options.onUsage?.(reported());
			};
			stream.on("end", settle);
			stream.on("error", (error) => {
				options.logger?.warn("dsh-connect-astudio: upstream stream failed mid-flight", error);
				settle();
			});
			stream.pipe(res);
		} catch (error) {
			if (!res.headersSent) json$2(res, 502, { error: { message: safeMessage$2(String(error)) } });
			else res.end();
		}
	}
	return {
		ready,
		baseUrl,
		token: () => secret,
		close: () => new Promise((resolve, reject) => {
			server.close((error) => error === void 0 ? resolve() : reject(error));
			server.closeAllConnections();
		})
	};
}
//#endregion
//#region src/session.ts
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
const ASTUDIO_STATE_DIR_ENV = "ASTUDIO_STATE_DIR";
/** DSH's own home, where profiles and sessions already live. */
function dshHome() {
	const configured = process.env.DSH_HOME;
	if (configured !== void 0 && configured.trim() !== "") return configured.trim();
	return join(homedir(), ".dsh");
}
/** Absolute path of the session file. */
function astudioSessionPath() {
	const override = process.env[ASTUDIO_STATE_DIR_ENV];
	if (override !== void 0 && override.trim() !== "") return join(override.trim(), "astudio-session.json");
	return join(dshHome(), "dsh-connect-astudio", "session.json");
}
/** A non-blank trimmed string, or undefined. */
function text(value) {
	return typeof value === "string" && value.trim() !== "" ? value.trim() : void 0;
}
/**
* Read the stored session, or `undefined` when none was ever saved.
*
* A corrupt or unreadable file reads as "not signed in" rather than throwing:
* losing the session must degrade to the sign-in form, never break startup.
*/
async function readAstudioSession(path = astudioSessionPath()) {
	try {
		const text_ = await readFile(path, "utf8");
		const value = JSON.parse(text_);
		if (typeof value !== "object" || value === null || Array.isArray(value)) return void 0;
		const record = value;
		const ssoSessionId = text(record.ssoSessionId);
		const accountId = text(record.accountId);
		if (ssoSessionId === void 0 || accountId === void 0) return void 0;
		const modelBearerToken = text(record.modelBearerToken);
		const expiresAt = Number(record.modelTokenExpiresAt);
		const nickname = text(record.nickname);
		const savedAt = text(record.savedAt);
		return {
			ssoSessionId,
			accountId,
			...modelBearerToken === void 0 ? {} : { modelBearerToken },
			...Number.isFinite(expiresAt) && expiresAt > 0 ? { modelTokenExpiresAt: expiresAt } : {},
			...nickname === void 0 ? {} : { nickname },
			...savedAt === void 0 ? {} : { savedAt }
		};
	} catch {
		return;
	}
}
/**
* Store the session, or delete the file when `undefined` is passed.
*
* Returns `false` when the write failed — a read-only home, a sandbox denial —
* so the caller can tell the user the sign-in lasts only this process.
*/
async function writeAstudioSession(session, path = astudioSessionPath()) {
	try {
		if (session === void 0 || session.ssoSessionId === "") {
			await rm(path, { force: true });
			return true;
		}
		await mkdir(dirname(path), { recursive: true });
		const payload = {
			...session,
			savedAt: (/* @__PURE__ */ new Date()).toISOString()
		};
		await writeFile(path, `${JSON.stringify(payload, null, 2)}\n`, {
			encoding: "utf8",
			mode: 384
		});
		await chmod(path, 384).catch(() => void 0);
		return true;
	} catch {
		return false;
	}
}
//#endregion
//#region src/status-paths.ts
/** Node-free constants and types shared by the Host and browser halves. */
/** Plugin-owned status endpoint consumed by its browser half. */
const ASTUDIO_STATUS_PATH = "/plugins/dsh-connect-astudio/status";
/** WeChat QR sign-in: mint a ticket and its QR image. */
const ASTUDIO_QR_START_PATH = "/plugins/dsh-connect-astudio/qr/start";
/** WeChat QR sign-in: read a ticket's scan state. */
const ASTUDIO_QR_POLL_PATH = "/plugins/dsh-connect-astudio/qr/poll";
/** Adopt a session from a pasted cookie pair (phone-code sign-in without WeChat). */
const ASTUDIO_PASTE_PATH = "/plugins/dsh-connect-astudio/session/paste";
/** Drop the stored session. */
const ASTUDIO_LOGOUT_PATH = "/plugins/dsh-connect-astudio/logout";
/** Show or hide one model in DSH's picker, from the card's own table. */
const ASTUDIO_SWITCH_PATH = "/plugins/dsh-connect-astudio/models/switch";
/** Collect today's daily-login points. */
const ASTUDIO_CLAIM_PATH = "/plugins/dsh-connect-astudio/claim";
//#endregion
//#region src/web-status.ts
function json$1(res, status, body) {
	const payload = JSON.stringify(body);
	res.writeHead(status, {
		"Content-Type": "application/json",
		"Content-Length": Buffer.byteLength(payload)
	});
	res.end(payload);
}
/** Strip anything session-shaped before a message crosses to the browser. */
function safeMessage$1(error) {
	return (error instanceof Error ? error.message : String(error)).replace(/[A-Za-z0-9_-]{24,}/gu, "[redacted]").slice(0, 500);
}
function loopbackRequest$1(req) {
	return loopbackHost(req.headers.host) && loopbackOrigin(req.headers.origin);
}
/** Assemble the card's status document. */
async function astudioWebStatus(deps, force = false) {
	if (force) await deps.refresh?.();
	let session;
	try {
		session = await deps.credential();
	} catch {
		return { status: "signed-out" };
	}
	if (session === void 0) return { status: "signed-out" };
	const daily = deps.daily === void 0 ? void 0 : await deps.daily().catch(() => void 0);
	const reward = deps.reward === void 0 ? void 0 : await deps.reward().catch(() => void 0);
	const blocked = deps.blockedModels?.() ?? [];
	const models = deps.models?.();
	const status = {
		status: "signed-in",
		account: session.accountId,
		modelCount: deps.modelCount(),
		...session.nickname === void 0 ? {} : { nickname: session.nickname },
		...models === void 0 || models.length === 0 ? {} : { models: models.map((model) => ({
			...model,
			disabled: blocked.includes(model.id)
		})) },
		...blocked.length === 0 ? {} : { blockedModels: [...blocked] },
		...daily === void 0 ? {} : { daily },
		...reward === void 0 ? {} : { reward }
	};
	try {
		const points = await deps.points(force);
		if (points === void 0) return status;
		return {
			...status,
			points: {
				general: points.general,
				spark: points.spark,
				...points.updatedAt === void 0 ? {} : { updatedAt: points.updatedAt },
				...points.expiresAt === void 0 ? {} : { expiresAt: points.expiresAt }
			},
			...deps.usage === void 0 ? {} : { todayUsage: await deps.usage().catch(() => void 0) }
		};
	} catch (error) {
		return {
			...status,
			pointsError: safeMessage$1(error)
		};
	}
}
/** The status route's request handler, extracted so tests can mount it bare. */
function astudioStatusHandler(deps) {
	return async (req, res) => {
		if (req.method !== "GET") {
			json$1(res, 405, { error: "method not allowed" });
			return;
		}
		if (!loopbackRequest$1(req)) {
			json$1(res, 403, { error: "request-not-trusted" });
			return;
		}
		const url = new URL(req.url ?? "/", "http://localhost");
		try {
			json$1(res, 200, await astudioWebStatus(deps, url.searchParams.get("refresh") === "1"));
		} catch (error) {
			json$1(res, 500, { error: safeMessage$1(error) });
		}
	};
}
/** Mount the GET status route on an optional webServer context. */
function registerAstudioStatusRoute(ctx, deps) {
	ctx.effect(() => {
		const dispose = ctx.webServer.register({
			kind: "exact",
			path: ASTUDIO_STATUS_PATH,
			handler: astudioStatusHandler(deps)
		});
		return () => {
			dispose();
		};
	}, "dsh-connect-astudio: Web status route");
	ctx.effect(() => {
		const dispose = ctx.webServer.register({
			kind: "exact",
			path: ASTUDIO_SWITCH_PATH,
			handler: astudioSwitchHandler(deps)
		});
		return () => {
			dispose();
		};
	}, "dsh-connect-astudio: Model switch route");
}
/** Cap the switch body: `{ id, disabled }` is under a hundred bytes. */
const SWITCH_BODY_LIMIT = 4096;
async function readSwitchBody(req) {
	const chunks = [];
	let length = 0;
	for await (const chunk of req) {
		const buffer = Buffer.from(chunk);
		length += buffer.length;
		if (length > SWITCH_BODY_LIMIT) return void 0;
		chunks.push(buffer);
	}
	try {
		const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
		return typeof value === "object" && value !== null && !Array.isArray(value) ? value : void 0;
	} catch {
		return;
	}
}
/**
* The model switch's request handler.
*
* A switch is a settings write, not an upstream call: it only changes which
* rows the provider exposes, so it costs no points and needs no session refresh.
*/
function astudioSwitchHandler(deps) {
	return async (req, res) => {
		if (req.method !== "POST") {
			json$1(res, 405, {
				ok: false,
				error: "method not allowed"
			});
			return;
		}
		if (!loopbackRequest$1(req)) {
			json$1(res, 403, {
				ok: false,
				error: "request-not-trusted"
			});
			return;
		}
		if (deps.switchModel === void 0) {
			json$1(res, 501, {
				ok: false,
				error: "switching is unavailable in this composition"
			});
			return;
		}
		const body = await readSwitchBody(req);
		if (body === void 0) {
			json$1(res, 400, {
				ok: false,
				error: "invalid body"
			});
			return;
		}
		const id = typeof body.id === "string" ? body.id.trim() : "";
		if (id === "") {
			json$1(res, 400, {
				ok: false,
				error: "id required"
			});
			return;
		}
		if (deps.knownModel !== void 0 && !deps.knownModel(id)) {
			json$1(res, 404, {
				ok: false,
				error: `unknown model: ${id}`
			});
			return;
		}
		try {
			json$1(res, 200, {
				ok: true,
				blocked: [...await deps.switchModel(id, body.disabled === true)]
			});
		} catch (error) {
			json$1(res, 500, {
				ok: false,
				error: safeMessage$1(error)
			});
		}
	};
}
//#endregion
//#region src/login-route.ts
function json(res, status, body) {
	const payload = JSON.stringify(body);
	res.writeHead(status, {
		"Content-Type": "application/json",
		"Content-Length": Buffer.byteLength(payload)
	});
	res.end(payload);
}
/** A browser-supplied message must not echo token material back. */
function safeMessage(error) {
	return (error instanceof Error ? error.message : String(error)).replace(/[A-Za-z0-9_-]{24,}/gu, "[redacted]").slice(0, 300);
}
function loopbackRequest(req) {
	return loopbackHost(req.headers.host) && loopbackOrigin(req.headers.origin);
}
/** The sign-in routes' handlers, extracted so tests can mount them bare. */
function astudioLoginHandlers(deps) {
	const guard = (req, res, method) => {
		if (req.method !== method) {
			json(res, 405, { error: "method not allowed" });
			return false;
		}
		if (!loopbackRequest(req)) {
			json(res, 403, { error: "request-not-trusted" });
			return false;
		}
		return true;
	};
	/** Cap the paste: a Cookie header from this console is under a kilobyte. */
	const readJsonBody = async (req) => {
		const chunks = [];
		let length = 0;
		for await (const chunk of req) {
			const buffer = Buffer.from(chunk);
			length += buffer.length;
			if (length > 8192) return void 0;
			chunks.push(buffer);
		}
		try {
			const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
			return typeof value === "object" && value !== null && !Array.isArray(value) ? value : void 0;
		} catch {
			return;
		}
	};
	return {
		async start(req, res) {
			if (!guard(req, res, "GET")) return;
			try {
				const ticket = await deps.start();
				if (ticket === void 0) {
					json(res, 502, { error: "AStudio sign-in is unavailable right now" });
					return;
				}
				json(res, 200, {
					ok: true,
					...ticket
				});
			} catch (error) {
				json(res, 502, { error: safeMessage(error) });
			}
		},
		async paste(req, res) {
			if (!guard(req, res, "POST")) return;
			const body = await readJsonBody(req);
			if (body === void 0) {
				json(res, 400, { error: "invalid body" });
				return;
			}
			const cookie = typeof body.cookie === "string" ? body.cookie : "";
			if (parsePastedSession(cookie) === void 0) {
				json(res, 400, { error: "cookie-missing-fields" });
				return;
			}
			try {
				const result = await deps.paste(cookie);
				json(res, 200, {
					ok: true,
					accountId: result.accountId,
					...result.nickname === void 0 ? {} : { nickname: result.nickname }
				});
			} catch (error) {
				json(res, 502, { error: safeMessage(error) });
			}
		},
		async poll(req, res) {
			if (!guard(req, res, "GET")) return;
			const url = new URL(req.url ?? "/", "http://localhost");
			const fd = (url.searchParams.get("fd") ?? "").trim();
			const accountId = (url.searchParams.get("accountId") ?? "").trim();
			if (fd === "") {
				json(res, 400, { error: "fd required" });
				return;
			}
			try {
				const result = await deps.poll(fd, accountId === "" ? void 0 : accountId);
				if (result.status === "authenticated") {
					json(res, 200, {
						status: "authenticated",
						accountId: result.session.accountId,
						...result.session.nickname === void 0 ? {} : { nickname: result.session.nickname }
					});
					return;
				}
				json(res, 200, result);
			} catch (error) {
				json(res, 502, {
					status: "unavailable",
					error: safeMessage(error)
				});
			}
		},
		async logout(req, res) {
			if (!guard(req, res, "POST")) return;
			try {
				await deps.logout();
				json(res, 200, { ok: true });
			} catch (error) {
				json(res, 502, { error: safeMessage(error) });
			}
		}
	};
}
/** Mount the sign-in routes on an optional webServer context. */
function registerAstudioLoginRoutes(ctx, deps) {
	const handlers = astudioLoginHandlers(deps);
	ctx.effect(() => {
		const disposers = [
			ctx.webServer.register({
				kind: "exact",
				path: ASTUDIO_QR_START_PATH,
				handler: handlers.start
			}),
			ctx.webServer.register({
				kind: "exact",
				path: ASTUDIO_QR_POLL_PATH,
				handler: handlers.poll
			}),
			ctx.webServer.register({
				kind: "exact",
				path: ASTUDIO_PASTE_PATH,
				handler: handlers.paste
			}),
			ctx.webServer.register({
				kind: "exact",
				path: ASTUDIO_LOGOUT_PATH,
				handler: handlers.logout
			})
		];
		return () => {
			for (const dispose of disposers) dispose();
		};
	}, "dsh-connect-astudio: Sign-in routes");
}
//#endregion
//#region src/usage.ts
/**
* Today's traffic through this plugin, counted from the gateway's own usage
* figures.
*
* AStudio's points ledger is not a usable meter here: the plugin's calls do
* not deduct points at all (the desktop client settles points per AC turn, and
* the plugin is not in that path), so a balance delta would read zero forever.
* What is measurable is what the gateway returns in each stream's final
* `usage` object, so that is what this counts.
*
* @module dsh-connect-astudio/usage
*/
/** Overrides the state directory, matching the session store. */
const ASTUDIO_STATE_DIR_ENV$2 = "ASTUDIO_STATE_DIR";
/** AStudio resets its daily pools at Beijing midnight. */
const LEDGER_TIMEZONE$1 = "Asia/Shanghai";
/** The current `YYYY-MM-DD` in the ledger's timezone. */
function ledgerDay(now = Date.now()) {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: LEDGER_TIMEZONE$1,
		year: "numeric",
		month: "2-digit",
		day: "2-digit"
	}).format(new Date(now));
}
function stateDir$1() {
	const override = process.env[ASTUDIO_STATE_DIR_ENV$2];
	if (override !== void 0 && override.trim() !== "") return override.trim();
	const dshHome = process.env.DSH_HOME;
	return join(dshHome !== void 0 && dshHome.trim() !== "" ? dshHome.trim() : join(homedir(), ".dsh"), "dsh-connect-astudio");
}
/** Absolute path of the usage record. */
function usagePath() {
	return join(stateDir$1(), "usage.json");
}
function finite(value) {
	const parsed = Number(value);
	return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : 0;
}
/** Read the record, or `undefined` when there is none or it cannot be read. */
async function readUsage(path = usagePath()) {
	try {
		const value = JSON.parse(await readFile(path, "utf8"));
		if (typeof value !== "object" || value === null || Array.isArray(value)) return void 0;
		const record = value;
		const day = typeof record.day === "string" ? record.day : "";
		if (day === "") return void 0;
		return {
			day,
			calls: finite(record.calls),
			inputTokens: finite(record.inputTokens),
			outputTokens: finite(record.outputTokens)
		};
	} catch {
		return;
	}
}
/** Persist the record; a failure is a lost counter, never a broken plugin. */
async function writeUsage(record, path = usagePath()) {
	try {
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, `${JSON.stringify(record, null, 2)}\n`, {
			encoding: "utf8",
			mode: 384
		});
	} catch {}
}
/** Roll the record over when the day changed. */
function rollDay(record, now = Date.now()) {
	const day = ledgerDay(now);
	if (record !== void 0 && record.day === day) return record;
	return {
		day,
		calls: 0,
		inputTokens: 0,
		outputTokens: 0
	};
}
/** Add one completed request to the record. */
function addUsage(record, usage) {
	return {
		...record,
		calls: record.calls + 1,
		inputTokens: record.inputTokens + finite(usage.input),
		outputTokens: record.outputTokens + finite(usage.output)
	};
}
//#endregion
//#region src/reward.ts
/**
* The daily-login reward bookkeeping.
*
* The upstream settles one reward per calendar day, so the plugin has to know
* which day it last collected for two reasons: to decide whether an automatic
* run should fire at all, and to render a button that cannot be pressed again
* once the day is done. The record lives beside the session.
*
* "Today" is Beijing time throughout — the same day boundary the account API
* uses, and the reason a machine in another zone still collects at the right
* moment.
*
* @module dsh-connect-astudio/reward
*/
/** Overrides the state directory, matching the session store. */
const ASTUDIO_STATE_DIR_ENV$1 = "ASTUDIO_STATE_DIR";
/** The account settles its daily pools at Beijing midnight. */
const LEDGER_TIMEZONE = "Asia/Shanghai";
/** The current `YYYY-MM-DD` in the ledger's timezone. */
function rewardDay(now = Date.now()) {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: LEDGER_TIMEZONE,
		year: "numeric",
		month: "2-digit",
		day: "2-digit"
	}).format(new Date(now));
}
function stateDir() {
	const override = process.env[ASTUDIO_STATE_DIR_ENV$1];
	if (override !== void 0 && override.trim() !== "") return override.trim();
	const dshHome = process.env.DSH_HOME;
	return join(dshHome !== void 0 && dshHome.trim() !== "" ? dshHome.trim() : join(homedir(), ".dsh"), "dsh-connect-astudio");
}
/** Absolute path of the reward record. */
function rewardPath() {
	return join(stateDir(), "reward.json");
}
/** Read the record, or `undefined` when there is none or it cannot be read. */
async function readRewardState(path = rewardPath()) {
	try {
		const value = JSON.parse(await readFile(path, "utf8"));
		if (typeof value !== "object" || value === null || Array.isArray(value)) return void 0;
		const record = value;
		const day = typeof record.day === "string" ? record.day : "";
		if (day === "") return void 0;
		const claimedAt = typeof record.claimedAt === "string" && record.claimedAt !== "" ? record.claimedAt : void 0;
		const gained = Number(record.gained);
		return {
			day,
			...claimedAt === void 0 ? {} : { claimedAt },
			...Number.isFinite(gained) && gained >= 0 ? { gained } : {}
		};
	} catch {
		return;
	}
}
/** Persist the record; a failure only means the next run retries. */
async function writeRewardState(state, path = rewardPath()) {
	try {
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, `${JSON.stringify(state, null, 2)}\n`, {
			encoding: "utf8",
			mode: 384
		});
	} catch {}
}
/** Whether the record already covers the current ledger day. */
function claimedToday(state, now = Date.now()) {
	return state !== void 0 && state.day === rewardDay(now);
}
//#endregion
//#region src/index.ts
const name = "llm-astudio";
const inject = ["llm"];
/**
* Runtime config schema. cordis resolves a loader entry's config through this
* schema before calling `apply`.
*
* `disabledModels` is deprecated: the list lives in `.astudio-models.json` (see
* `AstudioModelStore`) so a profile rewrite cannot silently drop it. The field
* stays only as the once-only migration source.
*/
const Config = Schema.object({ disabledModels: Schema.array(Schema.string()).description("Deprecated: moved to .astudio-models.json (read once for migration)").volatile() });
/**
* Read a config field whether the loader handed us the plain value or the
* volatile reference DSH 0.2.x commits edits into.
*/
function readField(value) {
	if (value === void 0) return void 0;
	return typeof value.get === "function" ? value.get() : value;
}
/** Minimum gap between two forced refreshes; each one costs an upstream call. */
const REFRESH_THROTTLE_MS = 5e3;
/** How long a points reading stays fresh for the card's polling. */
const POINTS_TTL_MS = 3e4;
/** How long the daily-plan reading stays fresh. */
const DAILY_TTL_MS = 10 * 6e4;
/**
* A token this close to expiry is treated as expired: the gateway would reject
* it mid-conversation otherwise.
*/
const TOKEN_SKEW_MS = 5 * 6e4;
/**
* Milliseconds until the next Beijing midnight.
*
* AStudio settles the daily reward at its own day boundary, so the automatic
* run is pinned to that instant rather than to a fixed local hour — the plugin
* behaves the same on a machine set to any timezone.
*/
function msUntilNextLedgerDay(now = Date.now()) {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Shanghai",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hour12: false
	}).formatToParts(new Date(now));
	const get = (type) => Number(parts.find((part) => part.type === type)?.value ?? 0);
	const elapsedSinceMidnight = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")) - Date.UTC(get("year"), get("month") - 1, get("day"));
	return Math.max(1e3, 1440 * 60 * 1e3 - elapsedSinceMidnight + 3e4);
}
function apply(ctx, config = {}) {
	/**
	* 模型禁用清单。
	*
	* 读**插件自己的文件**（内存副本），不再读 settings —— settings 文档被重置时
	* 整条 entry 会消失，schema 默认值（空数组 = 全部启用）会把用户的禁用静默抹掉。
	*/
	const modelStore = new AstudioModelStore(astudioModelsPath());
	modelStore.loadSync();
	const disabledModels = () => modelStore.blocked();
	const catalog = new AstudioCatalog();
	catalog.setBlocked(disabledModels());
	/** The stored session, loaded from disk on first use. */
	let session;
	let sessionLoaded = false;
	let lastRefresh = 0;
	let reapply;
	/**
	* Rebuild the provider's model snapshot.
	*
	* The adapter only exists once the shim is listening, but the model switch is
	* reachable from the page from the first render, well before that. A switch
	* landing in that window needs no replay: it filters the catalog, and the
	* adapter built afterwards reads that catalog, so its first snapshot already
	* reflects the change.
	*/
	let invalidateAdapter;
	let closed = false;
	/**
	* 目录变了之后必须做的一件事。
	*
	* `invalidateAdapter()` 只重建 adapter 内部的 profiles，**不会**通知前端；
	* 前端模型选择器监听 `llm/models-updated(provider)`，收到才重新拉
	* `listModels()`。漏掉广播的表现是「界面不更新，得手动刷新页面」。
	*/
	const announceModels = () => {
		invalidateAdapter?.();
		ctx.events.emit("llm/models-updated", ASTUDIO_PROVIDER);
	};
	let pointsReading;
	let pointsAt = 0;
	let usage;
	let usageLoaded = false;
	let dailyPlan;
	let dailyAt = 0;
	let rewardState;
	let rewardLoaded = false;
	const currentSession = async () => {
		if (!sessionLoaded) {
			sessionLoaded = true;
			session = await readAstudioSession();
		}
		return session;
	};
	/** Persist a sign-in; `false` means this process only. */
	const persist = (value) => writeAstudioSession(value);
	/**
	* The inference JWT, refreshed when it is missing or about to expire.
	*
	* The token lives months, so this normally reads the stored one; a rejected
	* or expired token is re-minted from the same web session and written back.
	*/
	const currentModelToken = async (stored) => {
		const active = stored ?? await currentSession();
		if (active === void 0) throw new AstudioSessionRejected("AStudio is not signed in");
		const freshest = active.modelTokenExpiresAt === void 0 || active.modelTokenExpiresAt - Date.now() > TOKEN_SKEW_MS;
		if (active.modelBearerToken !== void 0 && freshest) return active.modelBearerToken;
		const token = await fetchModelBearerToken(active);
		const expiresAt = jwtExpiresAt(token);
		const next = {
			...active,
			modelBearerToken: token,
			...expiresAt === void 0 ? {} : { modelTokenExpiresAt: expiresAt }
		};
		session = next;
		sessionLoaded = true;
		await persist(next);
		return token;
	};
	/** Add one completed request's token counts to today's record. */
	const noteUsage = async (input, output) => {
		if (!usageLoaded) {
			usageLoaded = true;
			usage = await readUsage();
		}
		const next = addUsage(rollDay(usage), {
			input,
			output
		});
		usage = next;
		writeUsage(next);
	};
	/** The account's daily-login reward, memoized. */
	const currentDaily = async () => {
		const stored = await currentSession();
		if (stored === void 0) return void 0;
		if (dailyPlan !== void 0 && Date.now() - dailyAt < DAILY_TTL_MS) return dailyPlan;
		const plan = await fetchDailyPlan(stored).catch(() => void 0);
		if (plan === void 0) return dailyPlan;
		dailyPlan = plan;
		dailyAt = Date.now();
		return plan;
	};
	/**
	* The account's point pools, memoized for {@link POINTS_TTL_MS}.
	*
	* `force` is the card's refresh button: it goes to the upstream ledger even
	* when a reading is still fresh.
	*/
	const currentPoints = async (force) => {
		const stored = await currentSession();
		if (stored === void 0) return void 0;
		if (!force && pointsReading !== void 0 && Date.now() - pointsAt < POINTS_TTL_MS) return pointsReading;
		const reading = await fetchPoints(stored);
		pointsReading = reading;
		pointsAt = Date.now();
		return reading;
	};
	/** Today's counters, rolled over when the Beijing day changed. */
	const currentUsage = async () => {
		if (!usageLoaded) {
			usageLoaded = true;
			usage = await readUsage();
		}
		return usage === void 0 ? void 0 : rollDay(usage);
	};
	/** The stored reward record, loaded on first use. */
	const currentReward = async () => {
		if (!rewardLoaded) {
			rewardLoaded = true;
			rewardState = await readRewardState();
		}
		return rewardState;
	};
	/**
	* Collect today's reward once.
	*
	* The upstream settles a single reward per calendar day, and an empty popup
	* list after `init-app` means exactly that: either this plugin already took
	* it, or the user collected it from the desktop client first. Both cases are
	* "done for today", so the day is recorded whenever the attempt completes —
	* otherwise the scheduler would spend two upstream calls an hour until
	* midnight re-confirming something that cannot change.
	*/
	const claimToday = async () => {
		const stored = await currentSession();
		if (stored === void 0) return void 0;
		if (claimedToday(await currentReward())) return void 0;
		const result = await claimDailyReward(stored);
		pointsReading = result.points;
		pointsAt = Date.now();
		const next = {
			day: rewardDay(),
			claimedAt: (/* @__PURE__ */ new Date()).toISOString(),
			...result.gained > 0 ? { gained: result.gained } : {}
		};
		rewardState = next;
		rewardLoaded = true;
		await writeRewardState(next);
		return result;
	};
	let rewardTimer;
	const REWARD_RETRY_MS = 3600 * 1e3;
	const scheduleReward = (delayMs) => {
		if (closed) return;
		rewardTimer = setTimeout(() => {
			(async () => {
				let retryIn = REWARD_RETRY_MS;
				try {
					const result = await claimToday();
					if (result?.claimed === true) {
						ctx.logger.info(`dsh-connect-astudio: daily reward collected (+${result.gained})`);
						retryIn = msUntilNextLedgerDay();
					} else if (result === void 0 && claimedToday(rewardState)) retryIn = msUntilNextLedgerDay();
				} catch (error) {
					ctx.logger.warn("dsh-connect-astudio: daily reward attempt failed; will retry", error);
				}
				if (!closed) scheduleReward(retryIn);
			})();
		}, Math.max(1e3, delayMs));
		rewardTimer.unref?.();
	};
	const shim = createAstudioShim({
		catalog,
		logger: ctx.logger,
		credential: async () => currentModelToken(),
		onUsage: (usage_) => {
			noteUsage(usage_.input ?? 0, usage_.output ?? 0);
		}
	});
	const settingsNs = ctx.fiber?.entry?.options?.id ?? "llm-astudio";
	ctx.inject(["webServer"], (webCtx) => registerAstudioStatusRoute(webCtx, {
		credential: async () => currentSession(),
		points: (force) => currentPoints(force),
		modelCount: () => catalog.count(),
		daily: () => currentDaily(),
		usage: () => currentUsage(),
		reward: () => currentReward(),
		blockedModels: () => [...catalog.blockedIds()],
		models: () => catalog.publicModels(),
		knownModel: (id) => catalog.entry(id) !== void 0,
		switchModel: async (id, disabled) => {
			const next = new Set(catalog.blockedIds());
			if (disabled) next.add(id);
			else next.delete(id);
			await modelStore.save([...next]);
			catalog.setBlocked(modelStore.blocked());
			announceModels();
			return [...catalog.blockedIds()];
		},
		refresh: async () => {
			const now = Date.now();
			if (now - lastRefresh < REFRESH_THROTTLE_MS) return;
			lastRefresh = now;
			pointsAt = 0;
			await reapply?.();
		}
	}));
	ctx.inject(["webServer"], (webCtx) => registerAstudioLoginRoutes(webCtx, {
		start: async () => startQr(),
		poll: async (fd, accountId) => {
			const result = await pollQr(fd, accountId);
			if (result.status === "authenticated") {
				session = result.session;
				sessionLoaded = true;
				pointsAt = 0;
				await persist(result.session);
				try {
					catalog.accept(await fetchCatalog(await currentModelToken(result.session)));
				} catch {}
				reapply?.();
			}
			return result;
		},
		logout: async () => {
			session = void 0;
			sessionLoaded = true;
			pointsReading = void 0;
			pointsAt = 0;
			dailyPlan = void 0;
			await persist(void 0);
			catalog.clear();
			reapply?.();
		},
		paste: async (cookie) => {
			const pasted = parsePastedSession(cookie);
			if (pasted === void 0) throw new Error("cookie-missing-fields");
			const adopted = await sessionFromPasted(pasted);
			session = adopted;
			sessionLoaded = true;
			pointsAt = 0;
			dailyAt = 0;
			await persist(adopted);
			try {
				catalog.accept(await fetchCatalog(adopted.modelBearerToken ?? await currentModelToken(adopted)));
			} catch {}
			reapply?.();
			return {
				accountId: adopted.accountId,
				...adopted.nickname === void 0 ? {} : { nickname: adopted.nickname }
			};
		}
	}));
	ctx.inject(["webServer"], (webCtx) => {
		webCtx.effect(() => {
			const send = (res, status, body) => {
				const payload = JSON.stringify(body);
				res.writeHead(status, {
					"Content-Type": "application/json",
					"Content-Length": Buffer.byteLength(payload)
				});
				res.end(payload);
			};
			const dispose = webCtx.webServer.register({
				kind: "exact",
				path: ASTUDIO_CLAIM_PATH,
				handler: async (req, res) => {
					if (req.method !== "POST") return send(res, 405, { error: "method not allowed" });
					if (!loopbackHost(req.headers.host) || !loopbackOrigin(req.headers.origin)) return send(res, 403, { error: "request-not-trusted" });
					if (await currentSession() === void 0) return send(res, 401, { error: "signed out" });
					try {
						if (claimedToday(await currentReward())) {
							pointsReading = await currentPoints(true).catch(() => pointsReading);
							return send(res, 200, {
								ok: true,
								claimed: false,
								gained: 0,
								alreadyClaimedToday: true
							});
						}
						const result = await claimToday();
						if (result === void 0) return send(res, 401, { error: "signed out" });
						send(res, 200, {
							ok: true,
							...result
						});
					} catch (error) {
						if (error instanceof AstudioSessionRejected) {
							session = void 0;
							sessionLoaded = true;
							catalog.clear();
							send(res, 401, { error: "AStudio session expired" });
							return;
						}
						send(res, 502, { error: error instanceof Error ? error.message : String(error) });
					}
				}
			});
			return () => {
				dispose();
			};
		}, "dsh-connect-astudio: Daily reward route");
	});
	const ownerFiber = ctx.fiber;
	ctx.inject(["settings"], (settingsCtx) => {
		settingsCtx.effect(() => settingsCtx.settings.configure({ auto: false }, ownerFiber));
	});
	ctx.effect(() => ctx.on("loader/volatile-update", ((paths) => {
		if (paths.length === 0) return;
		catalog.setBlocked(disabledModels());
		announceModels();
	})));
	ctx.effect(() => () => {
		closed = true;
		if (rewardTimer !== void 0) clearTimeout(rewardTimer);
		shim.close();
	});
	scheduleReward(15e3);
	shim.ready.then(async () => {
		if (closed) return;
		if (!modelStore.hasFile()) {
			const legacy = readField(config.disabledModels);
			if (Array.isArray(legacy) && legacy.length > 0) try {
				await modelStore.save(legacy);
				ctx.logger.info(`dsh-connect-astudio: migrated ${legacy.length} disabled model(s) from settings to ${astudioModelsPath()}`);
			} catch (error) {
				ctx.logger.warn("dsh-connect-astudio: migrating the model blocklist failed", error);
			}
		}
		catalog.setBlocked(disabledModels());
		const astudio = createAstudioAdapter(catalog, shim, {
			attachments: () => ctx.get("attachments"),
			processPathFromHostPath: (hostPath) => ctx.get("fs")?.processPathFromHostPath(hostPath)
		});
		invalidateAdapter = () => {
			astudio.invalidate();
		};
		const releaseAdapter = ctx.llm.registerAdapter([ASTUDIO_PROVIDER], astudio.adapter);
		const releaseDirectory = ctx.llm.registerConfigurableProviders([{
			provider: ASTUDIO_PROVIDER,
			displayName: "AStudio",
			settingsNs,
			settingsPath: [],
			declared: false
		}]);
		ctx.effect(() => () => {
			releaseAdapter();
			releaseDirectory();
		});
		reapply = async () => {
			if (closed) return;
			try {
				const stored = await currentSession();
				if (stored === void 0) {
					catalog.clear();
					astudio.invalidate();
					ctx.logger.warn("dsh-connect-astudio: no AStudio sign-in; offering no models until one is provided");
					return;
				}
				const token = await currentModelToken(stored);
				catalog.accept(await fetchCatalog(token));
				astudio.invalidate();
			} catch (error) {
				if (error instanceof AstudioSessionRejected) {
					session = void 0;
					sessionLoaded = true;
					catalog.clear();
					astudio.invalidate();
					ctx.logger.warn("dsh-connect-astudio: AStudio refused the session; sign in again to restore models");
					return;
				}
				ctx.logger.warn("dsh-connect-astudio: keeping the previous model list; unable to read the AStudio catalog", error);
			}
		};
		await reapply();
	}).catch((error) => ctx.logger.error("dsh-connect-astudio: failed to start loopback gateway", error));
}
//#endregion
export { ASTUDIO_ACCOUNT_BASE, ASTUDIO_BACKEND_ORIGIN, ASTUDIO_CATALOG_URL, ASTUDIO_CLAIM_PATH, ASTUDIO_ENTRY_ID, ASTUDIO_GATEWAY_URL, ASTUDIO_LOGOUT_PATH, ASTUDIO_PACKAGE, ASTUDIO_PASTE_PATH, ASTUDIO_PROVIDER, ASTUDIO_QR_POLL_PATH, ASTUDIO_QR_START_PATH, ASTUDIO_SSO_BASE, ASTUDIO_STATE_DIR_ENV, ASTUDIO_STATUS_PATH, ASTUDIO_SWITCH_PATH, AstudioCatalog, AstudioSessionRejected, Config, apply, astudioLoginHandlers, astudioSessionPath, astudioStatusHandler, astudioSwitchHandler, astudioWebStatus, createAstudioAdapter, createAstudioShim, fetchModelBearerToken, inject, jwtExpiresAt, loopbackHost, loopbackOrigin, name, observeUsage, parseCatalog, parsePastedSession, readAstudioSession, registerAstudioLoginRoutes, registerAstudioStatusRoute, sessionFromPasted, writeAstudioSession };
