/**
 * Identity shared by the host and browser halves.
 *
 * `ASTUDIO_ENTRY_ID` is the cordis patch entry id in `cordis.patch.yml`, which
 * also becomes the settings namespace in DSH 0.2.x. The browser half keys the
 * Plugins-page card by it, so changing the patch id without changing this
 * constant silently unhooks the page.
 */

/** Package name, used as the bundle key on the Plugins page. */
export const ASTUDIO_PACKAGE = 'dsh-connect-astudio'

/** Profile entry id declared by `cordis.patch.yml`. */
export const ASTUDIO_ENTRY_ID = 'llm-astudio'

/** LLM provider route registered with `ctx.llm`. */
export const ASTUDIO_PROVIDER = 'astudio'
