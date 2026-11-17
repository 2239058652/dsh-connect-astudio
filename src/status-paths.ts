/** Node-free constants and types shared by the Host and browser halves. */

/** Plugin-owned status endpoint consumed by its browser half. */
export const ASTUDIO_STATUS_PATH = '/plugins/dsh-connect-astudio/status'

/** WeChat QR sign-in: mint a ticket and its QR image. */
export const ASTUDIO_QR_START_PATH = '/plugins/dsh-connect-astudio/qr/start'

/** WeChat QR sign-in: read a ticket's scan state. */
export const ASTUDIO_QR_POLL_PATH = '/plugins/dsh-connect-astudio/qr/poll'

/** Adopt a session from a pasted cookie pair (phone-code sign-in without WeChat). */
export const ASTUDIO_PASTE_PATH = '/plugins/dsh-connect-astudio/session/paste'

/** Drop the stored session. */
export const ASTUDIO_LOGOUT_PATH = '/plugins/dsh-connect-astudio/logout'

/** Show or hide one model in DSH's picker, from the card's own table. */
export const ASTUDIO_SWITCH_PATH = '/plugins/dsh-connect-astudio/models/switch'

/** Collect today's daily-login points. */
export const ASTUDIO_CLAIM_PATH = '/plugins/dsh-connect-astudio/claim'

/** The account's two disconnected point pools, as AStudio's own UI splits them. */
export interface AstudioWebPoints {
  /** 通用积分 — `totalBalance` upstream. */
  general: number
  /** 星火积分 — `sparkTotalBalance` upstream; only spark models spend it. */
  spark: number
  /** ISO timestamp of the reading, so the card can show staleness. */
  updatedAt?: string
  /** Upstream's next expiry instant for the activity pool, when reported. */
  expiresAt?: string
}

/** One model as the account reports it. */
export interface AstudioWebModel {
  /** Wire slug sent to the gateway, e.g. `xopdsv4flash0731in`. */
  id: string
  /** The catalog's display name, e.g. `DeepSeek-V4-Flash`. */
  name: string
  /** Context window in tokens, when the catalog states one. */
  contextWindow?: number
  /** Reasoning efforts the model accepts, in catalog order. */
  reasoningEfforts?: readonly string[]
  /** True when the model accepts images. */
  image?: boolean
  /** True when the user switched this model off; the provider never serves it. */
  disabled?: boolean
}

/** The JSON document the plugin card renders. */
export type AstudioWebStatus =
  | { status: 'signed-out' }
  | {
    status: 'signed-in'
    /** Account id the session belongs to. */
    account?: string
    /** WeChat nickname when the scan carried one. */
    nickname?: string
    /** How many models the plugin is currently serving. */
    modelCount: number
    /** Every model the account can reach. */
    models?: AstudioWebModel[]
    /** Ids the user switched off. */
    blockedModels?: string[]
    points?: AstudioWebPoints
    pointsError?: string
    /** The account's daily-login reward, when the plan has one. */
    daily?: { enabled: boolean; points: number }
    /** The day the daily reward was last collected (Beijing date). */
    reward?: { day: string; claimedAt?: string; gained?: number }
    /** Today's traffic through this plugin, counted from gateway usage figures. */
    todayUsage?: { calls: number, inputTokens: number, outputTokens: number }
  }
  | { status: 'error'; message: string }

/** One account bound to the scanning WeChat identity, as the panel lists it. */
export interface AstudioWebAccount {
  accountId: string
  username?: string
}

/** A minted QR ticket; `image` is a `data:` URL produced host-side. */
export interface AstudioQrStart {
  fd: string
  image: string
  expiresAtMs: number
}

/** What one poll of a ticket answered. */
export type AstudioQrPoll =
  | { status: 'pending' }
  | { status: 'expired' }
  | { status: 'unavailable' }
  | { status: 'unbound' }
  | { status: 'no-credential' }
  | { status: 'select-account'; accounts: AstudioWebAccount[] }
  | { status: 'authenticated'; accountId: string; nickname?: string }

