window.__ModuleLoader__.load({
	id: "dsh-connect-astudio",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let _deepseek_ai_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");
		let react_jsx_runtime = require("react/jsx-runtime");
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
		//#endregion
		//#region src/client/card-css.ts
		/**
		* Card chrome for the Plugin configuration contribution.
		*
		* DSH ships the official card shell (`PluginCard`) inside
		* `@deepseek-ai/dsh-client-ui-settings-plugins`, but that package exports only
		* `apply`/`inject` at runtime — the component itself is package-private. The
		* class names below are a deliberate, literal copy of that shell's CSS module
		* (`PluginCard.module.css`, MIT) so a third-party card is indistinguishable
		* from a first-party one: same 16px radius, same hairline border, same
		* hover/open background swap, same `.16s` chevron rotation.
		*
		* The owner of the stylesheet is this plugin, and its tag id is namespaced to
		* this plugin, so a DSH release that restyles the official shell cannot leave
		* this card half-styled: the two simply drift.
		*/
		/** Stable tag id; mirrors how the official bundles tag their own stylesheets. */
		const STYLE_TAG_ID = "dsh-connect-astudio/AstudioCard.module.css";
		/** Prefix keeping every rule out of the official (hashed) class namespace. */
		const CSS = {
			card: "dlc_card",
			cardOpen: "dlc_cardOpen",
			header: "dlc_header",
			headText: "dlc_headText",
			name: "dlc_name",
			description: "dlc_description",
			chevron: "dlc_chevron",
			chevronOpen: "dlc_chevronOpen",
			body: "dlc_body",
			section: "dlc_section",
			heading: "dlc_heading",
			row: "dlc_row",
			status: "dlc_status",
			tiles: "dlc_tiles",
			tile: "dlc_tile",
			tileLabel: "dlc_tileLabel",
			tileValue: "dlc_tileValue",
			tileHint: "dlc_tileHint",
			text: "dlc_text",
			hint: "dlc_hint",
			error: "dlc_error",
			list: "dlc_list",
			listItem: "dlc_listItem",
			listMain: "dlc_listMain",
			listName: "dlc_listName",
			listNote: "dlc_listNote",
			listMeta: "dlc_listMeta",
			pill: "dlc_pill",
			refreshInner: "dlc_refreshInner",
			refreshSpin: "dlc_refreshSpin",
			tabs: "dlc_tabs",
			tab: "dlc_tab",
			tabActive: "dlc_tabActive",
			ctx: "dlc_ctx",
			table: "dlc_table",
			tableHeader: "dlc_tableHeader",
			tableRow: "dlc_tableRow",
			tableCell: "dlc_tableCell",
			tableId: "dlc_tableId",
			tableYes: "dlc_tableYes",
			tableRowOff: "dlc_tableRowOff",
			tableSwitch: "dlc_tableSwitch",
			dash: "dlc_dash",
			page: "dlc_page",
			panel: "dlc_panel",
			statusBar: "dlc_statusBar",
			statusBarText: "dlc_statusBarText",
			statusBarMeta: "dlc_statusBarMeta",
			field: "dlc_field",
			fieldLabel: "dlc_fieldLabel",
			input: "dlc_input",
			actions: "dlc_actions",
			switchList: "dlc_switchList",
			switchRow: "dlc_switchRow",
			switchBox: "dlc_switchBox",
			switchLabel: "dlc_switchLabel",
			switchId: "dlc_switchId",
			listNameOff: "dlc_listNameOff",
			pillOff: "dlc_pillOff",
			callout: "dlc_callout",
			calloutHead: "dlc_calloutHead",
			calloutTitle: "dlc_calloutTitle",
			calloutCount: "dlc_calloutCount",
			calloutText: "dlc_calloutText",
			badgeRoot: "dlc_badgeRoot",
			badgeButton: "dlc_badgeButton",
			badgeButtonOpen: "dlc_badgeButtonOpen",
			badgePanel: "dlc_badgePanel",
			badgePanelHead: "dlc_badgePanelHead",
			badgePanelTitle: "dlc_badgePanelTitle",
			badgeRefresh: "dlc_badgeRefresh",
			badgeRows: "dlc_badgeRows",
			badgeRow: "dlc_badgeRow",
			badgeRowTotal: "dlc_badgeRowTotal",
			badgeRowLabel: "dlc_badgeRowLabel",
			badgeRowValue: "dlc_badgeRowValue",
			badgeFoot: "dlc_badgeFoot"
		};
		const STYLESHEET = `
.dlc_card{border:.5px solid var(--dsw-alias-border-l4);background:var(--dsw-alias-bg-layer-3);border-radius:16px;list-style:none;transition:border-color .16s,background .16s}
.dlc_card:hover{border-color:var(--dsw-alias-label-dimmed)}
.dlc_cardOpen{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-label-dimmed)}
.dlc_header{appearance:none;width:100%;font:inherit;color:inherit;text-align:left;cursor:pointer;background:0 0;border:0;border-radius:12px;align-items:center;gap:12px;padding:14px 16px;display:flex}
.dlc_header:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.dlc_headText{flex-direction:column;flex:1;gap:4px;min-width:0;display:flex}
.dlc_name{color:var(--dsw-alias-label-primary);font-size:15px;font-weight:600;line-height:1.4}
.dlc_description{color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:1.5}
.dlc_chevron{color:var(--dsw-alias-label-tertiary);flex:none;transition:transform .16s}
.dlc_chevronOpen{transform:rotate(180deg)}
.dlc_body{border-top:.5px solid var(--dsw-alias-border-l2);margin:0 16px;padding-bottom:8px}
.dlc_section{flex-direction:column;gap:6px;padding:12px 0;display:flex}
.dlc_section+.dlc_section{border-top:.5px solid var(--dsw-alias-border-l2)}
.dlc_heading{color:var(--dsw-alias-label-primary);margin:0;font-size:13px;font-weight:500;line-height:1.5}
.dlc_row{align-items:center;gap:12px;flex-wrap:wrap;justify-content:space-between;display:flex}
.dlc_status{align-items:center;gap:8px;color:var(--dsw-alias-label-primary);font-size:13px;font-weight:500;line-height:1.5;display:flex}
.dlc_tiles{flex-wrap:wrap;gap:12px;display:flex}
.dlc_tile{box-sizing:border-box;flex:1 1 180px;min-width:0;padding:12px 14px;border:.5px solid var(--dsw-alias-border-l4);border-radius:8px;background:var(--dsw-alias-bg-layer-3)}
.dlc_tileLabel{align-items:center;gap:6px;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.5;display:flex}
.dlc_tileValue{margin-top:6px;color:var(--dsw-alias-label-primary);font-size:24px;font-weight:600;line-height:1.25}
.dlc_tileHint{margin-top:2px;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.5}
.dlc_text{color:var(--dsw-alias-label-secondary);margin:0;font-size:13px;line-height:1.5}
.dlc_hint{color:var(--dsw-alias-label-tertiary);margin:0;font-size:12px;line-height:1.5}
/* The official shell's equivalent rule names --dsw-alias-label-error, which no
   shipped theme defines (the text silently inherits). Use a token that exists. */
.dlc_error{color:var(--dsw-alias-state-error-primary);margin:0;font-size:12px;line-height:1.5}
.dlc_list{margin:8px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px}
.dlc_listItem{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.dlc_listMain{display:flex;align-items:baseline;gap:6px;min-width:0}
.dlc_listName{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dlc_listNote{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.5;flex:none}
.dlc_listMeta{display:inline-flex;align-items:center;gap:6px;flex:none}
/* Rate and promotion read as the same kind of thing — what a call costs — so
   they share one chip. Tabular figures stop the digits from drifting. */
.dlc_pill{padding:1px 8px;border-radius:999px;font-size:11px;line-height:18px;white-space:nowrap;font-variant-numeric:tabular-nums;background:var(--dsw-alias-state-success-subtle,rgba(34,160,107,.12));color:var(--dsw-alias-state-success-primary,#22a06b)}
.dlc_refreshInner{display:inline-flex;align-items:center;gap:6px}
.dlc_refreshSpin{animation:dlc_spin .7s linear infinite}
@keyframes dlc_spin{to{transform:rotate(360deg)}}
/* Two-tab switch (账户 / 模型). Plain buttons styled to the shell tokens — the
   official settings shell ships no public tab primitive, and the card already
   copies the shell chrome rather than importing it, so this stays consistent. */
.dlc_tabs{display:flex;gap:4px;padding:10px 0 2px;border-top:.5px solid var(--dsw-alias-border-l2);margin-top:2px}
.dlc_tab{appearance:none;font:inherit;cursor:pointer;background:0 0;border:0;color:var(--dsw-alias-label-tertiary);font-size:13px;font-weight:500;line-height:1.5;padding:6px 12px;border-radius:8px}
.dlc_tab:hover{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary)}
.dlc_tabActive{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
.dlc_ctx{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.5;white-space:nowrap;font-variant-numeric:tabular-nums}
/* The model table's column track is set inline by the component that renders
   its cells (GRID in AstudioAccountPanel), so a stale stylesheet from an
   earlier build cannot reflow the rows. These rules own only the shared chrome. */
.dlc_table{margin:8px 0 0;display:flex;flex-direction:column}
.dlc_tableHeader{align-items:center;display:grid;color:var(--dsw-alias-label-tertiary);font-size:12px;font-weight:500;line-height:1.5;padding:8px 8px;text-align:left;column-gap:12px}
.dlc_tableRow{align-items:center;display:grid;border-bottom:.5px solid var(--dsw-alias-border-l2);padding:5px 8px;column-gap:12px}
.dlc_tableRow:last-child{border-bottom:0}
.dlc_tableCell{align-items:center;display:flex;gap:6px;min-width:0;text-align:left;justify-content:flex-start;overflow:hidden}
.dlc_tableId{color:var(--dsw-alias-label-primary);font-size:12px;line-height:1.5;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.dlc_tableYes{color:var(--dsw-alias-state-business-primary);font-size:13px;line-height:1.5}
.dlc_tableCell>.dlc_listName{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* Numeric and enumerated columns hug the right edge, as in the reference list;
   the header spans need the flex context too or justify-content has no effect. */
.dlc_tableHeader>span{align-items:center;display:flex;min-width:0}
.dlc_tableHeader>span+span{align-items:center;display:flex;min-width:0;justify-content:flex-end}
.dlc_tableRow>.dlc_tableCell+span,.dlc_tableRow>.dlc_tableCell+.dlc_tableCell{justify-content:flex-end}
/* The switch column is a control, not a figure, so it centres instead of
   hugging the right edge like the numeric columns before it. */
.dlc_tableHeader>span:last-child,.dlc_tableRow>.dlc_tableCell:last-child{justify-content:center}
/* A hidden row stays listed, dimmed, so the switch that hid it stays reachable. */
.dlc_tableRowOff>.dlc_tableCell:not(:last-child){opacity:.45}
.dlc_tableCell>.dlc_tableSwitch{flex:none;width:15px;height:15px;margin:0;accent-color:var(--dsw-alias-brand-primary);cursor:pointer}
.dlc_tableCell>.dlc_tableSwitch:disabled{cursor:not-allowed;opacity:.5}
.dlc_dash{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.5}
/* DSH 0.2.x has no single card shell to copy: the bundle page, the row page
   and the provider-card seat are three different hosts, so the contributions
   share a plain vertical rhythm instead of the old list-item chrome. */
.dlc_page{display:flex;flex-direction:column;gap:16px;min-width:0}
.dlc_panel{display:flex;flex-direction:column;gap:12px;min-width:0}
.dlc_statusBar{align-items:center;gap:8px;flex-wrap:wrap;display:flex;padding:0;min-width:0}
.dlc_statusBar>button{margin-left:auto;flex:none}
.dlc_statusBarText{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:500;line-height:1.5}
.dlc_statusBarMeta{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dlc_field{display:flex;flex-direction:column;gap:6px;min-width:0}
.dlc_fieldLabel{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.5}
.dlc_input{box-sizing:border-box;width:100%;height:36px;padding:0 12px;border-radius:8px;border:.5px solid var(--dsw-alias-border-l4);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;outline:none}
.dlc_input:focus{border-color:var(--dsw-alias-state-business-primary);box-shadow:inset 0 0 0 .5px var(--dsw-alias-state-business-primary)}
.dlc_input:disabled{opacity:.6;cursor:not-allowed}
.dlc_actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
/* Disabled-model switch: one row per chat model, name and id on one line so a
   long id cannot push the checkbox out of alignment. */
.dlc_switchList{display:flex;flex-direction:column;gap:2px;margin-top:4px}
.dlc_switchRow{align-items:center;gap:10px;display:flex;padding:6px 8px;border-radius:8px;cursor:pointer;min-width:0}
.dlc_switchRow:hover{background:var(--dsw-alias-bg-layer-3)}
.dlc_switchBox{flex:none;width:16px;height:16px;margin:0;accent-color:var(--dsw-alias-brand-primary);cursor:pointer}
.dlc_switchBox:disabled{cursor:not-allowed}
.dlc_switchLabel{color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5;flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dlc_switchId{color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.5;margin-left:auto;flex:none;font-variant-numeric:tabular-nums}
/* A disabled model stays listed on the card, dimmed, so it can be restored. */
.dlc_listNameOff{color:var(--dsw-alias-label-tertiary);text-decoration:line-through}
.dlc_pillOff{padding:1px 8px;border-radius:999px;font-size:11px;line-height:18px;white-space:nowrap;background:var(--dsw-alias-bg-layer-4,rgba(127,127,127,.16));color:var(--dsw-alias-label-tertiary)}
/* Banner pointing at the row configuration page. It carries the only visible
   label for a control DSH itself renders as a quiet row-id button. */
.dlc_callout{border:.5px solid var(--dsw-alias-border-l4);border-left:2px solid var(--dsw-alias-brand-primary);border-radius:8px;background:var(--dsw-alias-bg-layer-3);padding:10px 14px;display:flex;flex-direction:column;gap:4px}
.dlc_calloutHead{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dlc_calloutTitle{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:600;line-height:1.5}
.dlc_calloutCount{padding:1px 8px;border-radius:999px;font-size:11px;line-height:18px;font-variant-numeric:tabular-nums;background:var(--dsw-alias-bg-layer-4,rgba(127,127,127,.16));color:var(--dsw-alias-label-secondary)}
.dlc_calloutText{color:var(--dsw-alias-label-secondary);margin:0;font-size:12px;line-height:1.6}
/* Composer credit badge. The composer clips its own overflow, so the panel is
   absolutely positioned above the button rather than portalled to <body>; that
   keeps it inside the composer's stacking context without a DOM move. */
.dlc_badgeRoot{position:relative;display:inline-flex;flex:none}
.dlc_badgeButton{appearance:none;font:inherit;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:0 0;color:var(--dsw-alias-label-tertiary)}
.dlc_badgeButton:hover{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary)}
.dlc_badgeButton:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.dlc_badgeButton:disabled{opacity:.5;cursor:not-allowed}
.dlc_badgeButtonOpen{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
.dlc_badgePanel{position:absolute;bottom:calc(100% + 6px);left:0;z-index:20;box-sizing:border-box;width:216px;padding:10px 12px;border:.5px solid var(--dsw-alias-border-l4);border-radius:10px;background:var(--dsw-alias-bg-layer-2);box-shadow:0 8px 24px rgba(0,0,0,.28);display:flex;flex-direction:column;gap:6px}
.dlc_badgePanelHead{display:flex;align-items:center;justify-content:space-between;gap:8px}
.dlc_badgePanelTitle{color:var(--dsw-alias-label-primary);font-size:12px;font-weight:600;line-height:1.5}
.dlc_badgeRefresh{appearance:none;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;border-radius:5px;background:0 0;color:var(--dsw-alias-label-tertiary)}
.dlc_badgeRefresh:hover{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary)}
.dlc_badgeRefresh:disabled{cursor:not-allowed;opacity:.6}
.dlc_badgeRows{display:flex;flex-direction:column;gap:2px}
.dlc_badgeRow{display:flex;align-items:baseline;justify-content:space-between;gap:12px;font-size:12px;line-height:1.6}
.dlc_badgeRowLabel{color:var(--dsw-alias-label-secondary)}
.dlc_badgeRowValue{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;font-weight:500}
.dlc_badgeRowTotal{border-top:.5px solid var(--dsw-alias-border-l2);margin-top:2px;padding-top:4px}
.dlc_badgeRowTotal>.dlc_badgeRowLabel,.dlc_badgeRowTotal>.dlc_badgeRowValue{color:var(--dsw-alias-label-primary);font-weight:600}
.dlc_badgeFoot{margin:0;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:1.5}
`;
		/**
		* Install the card stylesheet once per document.
		*
		* Called at module scope, so it runs while the module loader materializes this
		* bundle — the same moment the official bundles inject theirs, which is what
		* lets the loader inventory and dispose the tag with the module.
		*
		* An existing tag is refreshed in place rather than trusted: a client-module
		* reload re-runs this file while the previous instance's tag is still in the
		* document, and returning early there pairs new markup with the old rules —
		* which reads as a broken layout, not as a stale stylesheet.
		*/
		function ensureAstudioCardStyles() {
			if (typeof document === "undefined") return;
			const selector = `style[data-plugin-css=${JSON.stringify(STYLE_TAG_ID)}]`;
			const existing = document.querySelector(selector);
			if (existing !== null) {
				if (existing.textContent !== STYLESHEET) existing.textContent = STYLESHEET;
				return;
			}
			const tag = document.createElement("style");
			tag.dataset.plugin = "dsh-connect-astudio";
			tag.dataset.pluginCss = STYLE_TAG_ID;
			tag.textContent = STYLESHEET;
			document.head.appendChild(tag);
		}
		ensureAstudioCardStyles();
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
		//#region src/client/AstudioSignInPanel.tsx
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
		/** How often the panel asks the host about the current ticket. */
		const POLL_MS = 2e3;
		async function getJson(path) {
			const response = await fetch(path, {
				headers: { accept: "application/json" },
				credentials: "same-origin"
			});
			const value = await response.json().catch(() => void 0);
			if (value === void 0) throw new Error(`HTTP ${response.status}`);
			if (!response.ok) {
				const message = typeof value.error === "string" ? value.error : `HTTP ${response.status}`;
				throw new Error(message);
			}
			return value;
		}
		function AstudioSignInPanel({ t, onSignedIn }) {
			const [phase, setPhase] = (0, react.useState)("idle");
			const [ticket, setTicket] = (0, react.useState)(void 0);
			const [accounts, setAccounts] = (0, react.useState)([]);
			const [error, setError] = (0, react.useState)(void 0);
			const [cookie, setCookie] = (0, react.useState)("");
			const [pasting, setPasting] = (0, react.useState)(false);
			const [pasteError, setPasteError] = (0, react.useState)(void 0);
			const mounted = (0, react.useRef)(true);
			(0, react.useEffect)(() => {
				mounted.current = true;
				return () => {
					mounted.current = false;
				};
			}, []);
			const start = (0, react.useCallback)(async () => {
				setPhase("starting");
				setError(void 0);
				setAccounts([]);
				try {
					const reply = await getJson(ASTUDIO_QR_START_PATH);
					if (reply.ok !== true || typeof reply.fd !== "string" || typeof reply.image !== "string") throw new Error(reply.error ?? "no ticket");
					if (!mounted.current) return;
					setTicket({
						fd: reply.fd,
						image: reply.image,
						expiresAtMs: Number(reply.expiresAtMs ?? 0)
					});
					setPhase("waiting");
				} catch (failure) {
					if (!mounted.current) return;
					setError(t("signInFailed", { message: failure instanceof Error ? failure.message : String(failure) }));
					setPhase("failed");
				}
			}, [t]);
			const apply = (0, react.useCallback)((reply) => {
				switch (reply.status) {
					case "pending": return;
					case "select-account":
						setAccounts(Array.isArray(reply.accounts) ? reply.accounts : []);
						setPhase("select");
						return;
					case "authenticated":
						onSignedIn(typeof reply.nickname === "string" ? reply.nickname : reply.accountId);
						setPhase("idle");
						setTicket(void 0);
						return;
					case "expired":
						setPhase("expired");
						setTicket(void 0);
						return;
					case "unbound":
						setError(t("signInUnbound"));
						setPhase("failed");
						return;
					case "no-credential":
						setError(t("signInNoCredential"));
						setPhase("failed");
						return;
					default:
						setError(t("signInUnavailable"));
						setPhase("failed");
				}
			}, [onSignedIn, t]);
			const poll = (0, react.useCallback)(async (fd, accountId) => {
				const query = new URLSearchParams({ fd });
				if (accountId !== void 0 && accountId !== "") query.set("accountId", accountId);
				try {
					const reply = await getJson(`${ASTUDIO_QR_POLL_PATH}?${query.toString()}`);
					if (mounted.current) apply(reply);
				} catch (failure) {
					if (!mounted.current) return;
					setError(t("signInFailed", { message: failure instanceof Error ? failure.message : String(failure) }));
					setPhase("failed");
				}
			}, [apply, t]);
			(0, react.useEffect)(() => {
				if (phase !== "waiting" || ticket === void 0) return;
				const timer = window.setInterval(() => {
					poll(ticket.fd);
				}, POLL_MS);
				return () => {
					window.clearInterval(timer);
				};
			}, [
				phase,
				poll,
				ticket
			]);
			const paste = (0, react.useCallback)(async () => {
				const value = cookie.trim();
				if (value === "") return;
				setPasting(true);
				setPasteError(void 0);
				try {
					const response = await fetch(ASTUDIO_PASTE_PATH, {
						method: "POST",
						headers: {
							accept: "application/json",
							"content-type": "application/json"
						},
						credentials: "same-origin",
						body: JSON.stringify({ cookie: value })
					});
					const reply = await response.json().catch(() => void 0);
					if (!response.ok || reply?.ok !== true) throw new Error(reply?.error ?? `HTTP ${response.status}`);
					setCookie("");
					onSignedIn(typeof reply.nickname === "string" ? reply.nickname : reply.accountId);
				} catch (failure) {
					if (!mounted.current) return;
					const message = failure instanceof Error ? failure.message : String(failure);
					setPasteError(message === "cookie-missing-fields" ? t("pasteMissingFields") : t("signInFailed", { message }));
				} finally {
					if (mounted.current) setPasting(false);
				}
			}, [
				cookie,
				onSignedIn,
				t
			]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: CSS.section,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
						className: CSS.heading,
						children: t("signInHeading")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: CSS.hint,
						children: t("signInHint")
					}),
					ticket === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: CSS.row,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("img", {
							src: ticket.image,
							alt: "WeChat sign-in QR code",
							width: 180,
							height: 180
						})
					}),
					phase === "starting" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: CSS.hint,
						children: t("signInStarting")
					}) : null,
					phase === "waiting" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: CSS.hint,
						children: t("signInWaiting")
					}) : null,
					phase === "select" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: CSS.text,
						children: t("signInSelectAccount")
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: CSS.actions,
						children: accounts.map((account) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button, {
							variant: "outline",
							size: "sm",
							onClick: () => {
								if (ticket !== void 0) poll(ticket.fd, account.accountId);
							},
							children: account.username ?? account.accountId
						}, account.accountId))
					})] }) : null,
					phase === "expired" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: CSS.hint,
						children: t("signInExpired")
					}) : null,
					phase === "idle" || phase === "expired" || phase === "failed" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: CSS.actions,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button, {
							variant: "primary",
							size: "sm",
							onClick: () => void start(),
							children: phase === "idle" ? t("signInHeading") : t("signInRetry")
						})
					}) : null,
					error === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: CSS.error,
						children: error
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: CSS.section,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
								className: CSS.heading,
								children: t("pasteHeading")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: CSS.hint,
								children: t("pasteHint")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: CSS.field,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
									className: CSS.fieldLabel,
									htmlFor: "dlc-paste-cookie",
									children: t("pasteLabel")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									id: "dlc-paste-cookie",
									className: CSS.input,
									type: "password",
									autoComplete: "off",
									spellCheck: false,
									placeholder: "ssoSessionId=…; account_id=…",
									value: cookie,
									disabled: pasting,
									onChange: (event) => {
										setCookie(event.target.value);
									}
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: CSS.actions,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button, {
									variant: "outline",
									size: "sm",
									disabled: pasting || cookie.trim() === "",
									onClick: () => void paste(),
									children: pasting ? t("pasteBusy") : t("pasteSubmit")
								})
							}),
							pasteError === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: CSS.error,
								children: pasteError
							})
						]
					})
				]
			});
		}
		//#endregion
		//#region src/client/AstudioAccountPanel.tsx
		/**
		* Account, points and model table for the full-page surface.
		*
		* Presentational: the page owns the status transport, so a single poll feeds
		* everything below.
		*/
		/**
		* The model table's column track, inline rather than in the stylesheet.
		*
		* A client-module reload can leave a previous build's stylesheet in the
		* document, and a stale column track there silently reflows six cells into
		* three — headers land mid-row and checkboxes drop to a second line. An inline
		* value is emitted by the same bundle that renders the cells, so markup and
		* geometry can never disagree.
		*/
		const GRID = { gridTemplateColumns: "minmax(150px, 1.6fr) minmax(130px, 1.4fr) 76px 92px 56px 56px" };
		function dotState(status) {
			switch (status) {
				case "signed-in": return "done";
				case "error": return "error";
				default: return "idle";
			}
		}
		function formatNumber$1(value) {
			return new Intl.NumberFormat(void 0).format(value);
		}
		function formatTime$1(ms) {
			return new Intl.DateTimeFormat(void 0, {
				dateStyle: "medium",
				timeStyle: "short"
			}).format(new Date(ms));
		}
		/** Compact token count: 262144 → `262K`, 1_048_576 → `1M`. */
		function formatContext(value) {
			if (value >= 1e6) {
				const millions = value / 1e6;
				return `${Math.round(millions * 10) / 10}M`;
			}
			if (value >= 1e3) return `${Math.round(value / 1e3)}K`;
			return String(value);
		}
		function renderModelRow(model, t, options) {
			const off = model.disabled === true;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: off ? `${CSS.tableRow} ${CSS.tableRowOff}` : CSS.tableRow,
				style: GRID,
				role: "row",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: CSS.tableCell,
						role: "gridcell",
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", {
							className: CSS.tableId,
							title: model.id,
							children: model.id
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: CSS.tableCell,
						role: "gridcell",
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: CSS.listName,
							title: model.name,
							children: model.name
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: CSS.tableCell,
						role: "gridcell",
						children: model.contextWindow === void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: CSS.dash,
							children: "—"
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: CSS.ctx,
							children: formatContext(model.contextWindow)
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: CSS.tableCell,
						role: "gridcell",
						children: model.reasoningEfforts === void 0 || model.reasoningEfforts.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: CSS.dash,
							children: "—"
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: CSS.ctx,
							children: model.reasoningEfforts.join("/")
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: CSS.tableCell,
						role: "gridcell",
						children: model.image === true ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: CSS.tableYes,
							children: "✓"
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: CSS.dash,
							children: "—"
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: CSS.tableCell,
						role: "gridcell",
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							type: "checkbox",
							className: CSS.tableSwitch,
							checked: !off,
							disabled: options.busy,
							"aria-label": model.name,
							title: off ? t("switchHidden") : t("switchShown"),
							onChange: (event) => options.onToggle(model.id, !event.target.checked)
						})
					})
				]
			}, model.id);
		}
		/** One labelled number: the general or the Spark point pool. */
		function PointsTile({ label, value, hint }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: CSS.tile,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: CSS.tileLabel,
						children: label
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: CSS.tileValue,
						children: formatNumber$1(value)
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: CSS.tileHint,
						children: hint
					})
				]
			});
		}
		function AstudioAccountPanel({ t, status, busy, onRefresh, onReload, onCredentialChanged }) {
			const [tab, setTab] = (0, react.useState)("account");
			const [signingOut, setSigningOut] = (0, react.useState)(false);
			const [claiming, setClaiming] = (0, react.useState)(false);
			const [claimMessage, setClaimMessage] = (0, react.useState)(void 0);
			/** The model whose switch is mid-write; every switch is dead while it runs. */
			const [switching, setSwitching] = (0, react.useState)(void 0);
			const [switchMessage, setSwitchMessage] = (0, react.useState)(void 0);
			const label = status.status === "signed-in" ? status.nickname === void 0 ? t("signedInAs", { account: status.account ?? "" }) : t("signedInAs", { account: status.nickname }) : status.status === "error" ? t("requestFailed") : t("signedOut");
			const updatedMs = status.status === "signed-in" && status.points?.updatedAt !== void 0 ? Date.parse(status.points.updatedAt) : NaN;
			const expiresMs = status.status === "signed-in" && status.points?.expiresAt !== void 0 ? Date.parse(status.points.expiresAt) : NaN;
			const models = status.status === "signed-in" ? status.models : void 0;
			const todayKey = new Intl.DateTimeFormat("en-CA", {
				timeZone: "Asia/Shanghai",
				year: "numeric",
				month: "2-digit",
				day: "2-digit"
			}).format(/* @__PURE__ */ new Date());
			const reward = status.status === "signed-in" ? status.reward : void 0;
			const claimedToday = reward !== void 0 && reward.day === todayKey;
			const claimedAtMs = reward?.claimedAt === void 0 ? void 0 : Date.parse(reward.claimedAt);
			const signOut = async () => {
				setSigningOut(true);
				try {
					await fetch(ASTUDIO_LOGOUT_PATH, {
						method: "POST",
						headers: { accept: "application/json" },
						credentials: "same-origin"
					});
				} catch {} finally {
					setSigningOut(false);
					onCredentialChanged();
				}
			};
			const claim = async () => {
				setClaiming(true);
				setClaimMessage(void 0);
				try {
					const response = await fetch(ASTUDIO_CLAIM_PATH, {
						method: "POST",
						headers: { accept: "application/json" },
						credentials: "same-origin"
					});
					const value = await response.json().catch(() => void 0);
					if (!response.ok || value?.ok !== true) throw new Error(value?.error ?? `HTTP ${response.status}`);
					setClaimMessage(value.claimed === true ? t("claimGained", { points: value.gained ?? 0 }) : t("claimedToday"));
					onRefresh();
				} catch (failure) {
					setClaimMessage(t("claimFailed", { message: failure instanceof Error ? failure.message : String(failure) }));
				} finally {
					setClaiming(false);
				}
			};
			/**
			* Hide or show one model, then re-read the status.
			*
			* No optimistic update: the checkbox reflects what the host actually stored,
			* so a rejected settings write leaves the table telling the truth instead of
			* showing a switch that silently reverts on the next poll.
			*/
			const toggleModel = async (id, disabled) => {
				setSwitching(id);
				setSwitchMessage(void 0);
				try {
					const response = await fetch(ASTUDIO_SWITCH_PATH, {
						method: "POST",
						headers: {
							"content-type": "application/json",
							accept: "application/json"
						},
						credentials: "same-origin",
						body: JSON.stringify({
							id,
							disabled
						})
					});
					const value = await response.json().catch(() => void 0);
					if (!response.ok || value?.ok !== true) throw new Error(value?.error ?? `HTTP ${response.status}`);
					await onReload();
				} catch (failure) {
					setSwitchMessage(t("switchFailed", { message: failure instanceof Error ? failure.message : String(failure) }));
				} finally {
					setSwitching(void 0);
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: CSS.panel,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: CSS.section,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: CSS.row,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: CSS.status,
								role: "status",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.StateDot, { state: dotState(status.status) }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: label }),
									status.status === "signed-in" && status.nickname !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Tag, {
										tone: "neutral",
										children: status.account ?? ""
									}) : null
								]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: CSS.listMeta,
								children: [status.status === "signed-in" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button, {
									variant: "outline",
									size: "sm",
									disabled: signingOut,
									onClick: () => void signOut(),
									children: t("signOut")
								}) : null, /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button, {
									variant: "outline",
									size: "sm",
									disabled: busy,
									onClick: onRefresh,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: CSS.refreshInner,
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconRefreshOutlineMedium, { className: busy ? CSS.refreshSpin : void 0 }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: busy ? t("refreshing") : t("refresh") })]
									})
								})]
							})]
						})
					}),
					status.status === "signed-in" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: CSS.tabs,
						role: "tablist",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							role: "tab",
							"aria-selected": tab === "account",
							className: tab === "account" ? `${CSS.tab} ${CSS.tabActive}` : CSS.tab,
							onClick: () => setTab("account"),
							children: t("tabPoints")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							role: "tab",
							"aria-selected": tab === "models",
							className: tab === "models" ? `${CSS.tab} ${CSS.tabActive}` : CSS.tab,
							onClick: () => setTab("models"),
							children: t("tabModels")
						})]
					}), tab === "account" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: CSS.section,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
								className: CSS.heading,
								children: t("pointsHeading")
							}),
							status.points === void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: CSS.text,
								children: t("pointsUnavailable")
							}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: CSS.tiles,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PointsTile, {
										label: t("generalPoints"),
										value: status.points.general,
										hint: t("generalPointsHint")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PointsTile, {
										label: t("sparkPoints"),
										value: status.points.spark,
										hint: t("sparkPointsHint")
									})]
								}),
								status.daily === void 0 || status.daily.enabled === false ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: CSS.actions,
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Button, {
										variant: "primary",
										size: "sm",
										disabled: claiming || claimedToday,
										onClick: () => void claim(),
										children: claiming ? t("claiming") : claimedToday ? t("claimedToday") : `${t("claimDaily")}${status.daily.points > 0 ? ` +${status.daily.points}` : ""}`
									}), claimMessage !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: CSS.hint,
										children: claimMessage
									}) : claimedToday && claimedAtMs !== void 0 && !Number.isNaN(claimedAtMs) ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: CSS.hint,
										children: t("claimedAt", { time: formatTime$1(claimedAtMs) })
									}) : null]
								}),
								Number.isNaN(updatedMs) ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: CSS.hint,
									children: t("updatedAt", { time: formatTime$1(updatedMs) })
								}),
								Number.isNaN(expiresMs) ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: CSS.hint,
									children: t("expiresAt", { time: formatTime$1(expiresMs) })
								})
							] }),
							status.pointsError === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: CSS.error,
								children: t("pointsError", { message: status.pointsError })
							})
						]
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: CSS.section,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: CSS.row,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
									className: CSS.heading,
									children: t("modelsHeading")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.Tag, {
									tone: "neutral",
									children: t("modelsTag", { count: status.modelCount })
								})]
							}),
							models === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: CSS.table,
								role: "grid",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: CSS.tableHeader,
									style: GRID,
									role: "row",
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											role: "columnheader",
											children: t("modelsColId")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											role: "columnheader",
											children: t("modelsColName")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											role: "columnheader",
											children: t("modelsColContext")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											role: "columnheader",
											children: t("modelsColReasoning")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											role: "columnheader",
											children: t("modelsColImage")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											role: "columnheader",
											children: t("modelsColSwitch")
										})
									]
								}), models.map((model) => renderModelRow(model, t, {
									busy: switching !== void 0,
									onToggle: (id, disabled) => void toggleModel(id, disabled)
								}))]
							}),
							models === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: CSS.hint,
								children: t("modelsSwitchHint")
							}),
							switchMessage === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: CSS.error,
								children: switchMessage
							})
						]
					})] }) : null,
					status.status === "signed-out" ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: CSS.text,
						children: t("signInHint")
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(AstudioSignInPanel, {
						t,
						onSignedIn: onCredentialChanged
					})] }) : null,
					status.status === "error" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: CSS.error,
						children: status.message
					}) : null
				]
			});
		}
		//#endregion
		//#region src/client/use-astudio-status.ts
		/** Shared status transport for every browser surface this plugin contributes. */
		/** Shortest time the refresh control stays visibly busy. */
		const MIN_BUSY_MS = 600;
		/**
		* Poll the host status route.
		*
		* `pollMs` is optional: the full page keeps the account fresh in the background
		* only while signed in; the sign-in card refreshes on demand.
		*/
		function useAstudioStatus(t, options = {}) {
			const { pollMs } = options;
			const [status, setStatus] = (0, react.useState)({ status: "signed-out" });
			const [busy, setBusy] = (0, react.useState)(false);
			const mounted = (0, react.useRef)(true);
			(0, react.useEffect)(() => {
				mounted.current = true;
				return () => {
					mounted.current = false;
				};
			}, []);
			const load = (0, react.useCallback)(async (signal, force = false) => {
				try {
					const response = await fetch(force ? `${ASTUDIO_STATUS_PATH}?refresh=1` : ASTUDIO_STATUS_PATH, {
						headers: { accept: "application/json" },
						credentials: "same-origin",
						...signal === void 0 ? {} : { signal }
					});
					const value = await response.json().catch(() => void 0);
					if (!response.ok) throw new Error(`HTTP ${response.status}`);
					if (mounted.current && signal?.aborted !== true && value !== void 0) setStatus(value);
				} catch (error) {
					if (mounted.current && signal?.aborted !== true) setStatus({
						status: "error",
						message: error instanceof Error ? error.message : t("requestFailed")
					});
				}
			}, [t]);
			const refresh = (0, react.useCallback)(async (force = false) => {
				setBusy(true);
				const started = Date.now();
				try {
					await load(void 0, force);
				} finally {
					const elapsed = Date.now() - started;
					if (elapsed < MIN_BUSY_MS) await new Promise((resolve) => window.setTimeout(resolve, MIN_BUSY_MS - elapsed));
					if (mounted.current) setBusy(false);
				}
			}, [load]);
			(0, react.useEffect)(() => {
				const controller = new AbortController();
				load(controller.signal);
				return () => {
					controller.abort();
				};
			}, [load]);
			(0, react.useEffect)(() => {
				if (pollMs === void 0 || status.status !== "signed-in") return;
				const controller = new AbortController();
				const timer = window.setInterval(() => {
					load(controller.signal);
				}, pollMs);
				return () => {
					window.clearInterval(timer);
					controller.abort();
				};
			}, [
				load,
				pollMs,
				status.status
			]);
			return {
				status,
				busy,
				refresh,
				reload: load
			};
		}
		//#endregion
		//#region src/client/AstudioPluginPage.tsx
		/** Account, points and model table, with the page supplying the chrome. */
		function AstudioPluginPage({ t }) {
			const { status, busy, refresh, reload } = useAstudioStatus(t, { pollMs: 6e4 });
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: CSS.page,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: CSS.text,
					children: t("intro")
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(AstudioAccountPanel, {
					t,
					status,
					busy,
					onRefresh: () => void refresh(true),
					onReload: () => reload(),
					onCredentialChanged: () => void refresh(true)
				})]
			});
		}
		//#endregion
		//#region src/client/AstudioRowConfig.tsx
		/**
		* The `llm-astudio` row page on the Plugins screen: the model switch.
		*
		* DSH 0.2.x only passes an editable form to `plugins.row.config`; the bundle
		* page is read-only. Writes go through `form.mutate`, which fences on the
		* revision the page read and persists into the profile patch.
		*/
		/** The stored disabled-model list, ignoring anything not a non-empty string. */
		function idList(value) {
			if (!Array.isArray(value)) return [];
			return value.filter((id) => typeof id === "string" && id !== "");
		}
		/** The model switch. */
		function AstudioRowConfig({ t, form }) {
			const section = form?.state.value ?? {};
			const [modelsMessage, setModelsMessage] = (0, react.useState)(void 0);
			const [modelsSaving, setModelsSaving] = (0, react.useState)(false);
			const [pending, setPending] = (0, react.useState)(void 0);
			const { status } = useAstudioStatus(t);
			const stored = idList(section.disabledModels);
			const selected = pending ?? stored;
			const models = status.status === "signed-in" ? status.models ?? [] : [];
			const editable = form !== void 0 && form.state.status === "ready" && form.state.writable;
			/**
			* Write the whole list in one mutation.
			*
			* A wholesale set keeps the stored order equal to the check order and
			* produces one revision bump per click.
			*/
			const writeModels = async (ids) => {
				if (form === void 0) return;
				setModelsSaving(true);
				setModelsMessage(void 0);
				setPending(ids);
				try {
					const accepted = await form.mutate([ids.length === 0 ? {
						op: "unset",
						path: ["disabledModels"]
					} : {
						op: "set",
						path: ["disabledModels"],
						value: ids
					}], form.state.revision);
					setModelsMessage(accepted ? t("modelsSaved") : t("saveFailed"));
					if (accepted) setPending(void 0);
				} catch {
					setModelsMessage(t("saveFailed"));
					setPending(void 0);
				} finally {
					setModelsSaving(false);
				}
			};
			const toggleModel = (id, on) => {
				const next = on ? [...selected, id] : selected.filter((item) => item !== id);
				writeModels(next);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: CSS.page,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: CSS.section,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
							className: CSS.heading,
							children: t("disableModelsHeading")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: CSS.hint,
							children: t("disableModelsHint")
						}),
						status.status !== "signed-in" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: CSS.hint,
							children: t("rowSignedOut")
						}) : models.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: CSS.hint,
							children: t("disableModelsEmpty")
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: CSS.switchList,
							role: "group",
							"aria-label": t("disableModelsHeading"),
							children: models.map((model) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: CSS.switchRow,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										type: "checkbox",
										className: CSS.switchBox,
										checked: !selected.includes(model.id),
										disabled: !editable || modelsSaving,
										onChange: (event) => toggleModel(model.id, !event.target.checked)
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: CSS.switchLabel,
										children: model.name
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: CSS.switchId,
										children: model.id
									})
								]
							}, model.id))
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: CSS.actions,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: CSS.hint,
								children: t("disableModelsCount", { count: selected.length })
							}), modelsMessage === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: CSS.hint,
								children: modelsMessage
							})]
						})
					]
				})
			});
		}
		//#endregion
		//#region src/client/astudio-icon.ts
		/**
		* 讯飞星辰 AStudio 的官方标志（SVG data URI）。
		*
		* 取自 `agent.xfyun.cn/studio-portal/assets/logo-*.svg`：蓝色/紫色渐变的两片
		* 玻璃质感图形，带内阴影与噪点。
		*
		* 相对源图只删了 Figma 导出的两类无用产物：
		*   · `<foreignObject><div style="backdrop-filter:blur()">` —— 空 div，用来伪造
		*     背景模糊，在 `<img>` 渲染时什么都不产出（连同只被它引用的 `bgblur_*`
		*     裁剪路径一起删）；
		*   · `data-figma-bg-blur-radius` —— Figma 私有属性，标准渲染器忽略。
		*
		* **必须保留**：`paint0_radial_*` / `paint1_linear_*`（渐变色）、
		* `filter0_in_*` / `filter1_in_*`（玻璃质感的内阴影 + 噪点）、`clip0_*`
		* （全画布裁剪）—— 删掉渐变就变黑、删掉滤镜就成两块纯色。
		*/
		const ASTUDIO_ICON_DATA_URI = "data:image/svg+xml,%3Csvg%20viewBox%3D%220%200%20570%20570%22%20fill%3D%22none%22%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%3E%20%3Cg%20clip-path%3D%22url(%23clip0_11737_4270)%22%3E%20%3Cpath%20d%3D%22M406.086%20138.313L390.073%20251.904L375.33%20356.49L360.375%20462.578C357.386%20483.783%20329.457%20489.542%20318.323%20471.25L263.799%20381.675C259.744%20375.014%20252.566%20370.887%20244.769%20370.734L111.543%20368.13C90.0053%20367.708%2081.011%20340.408%2098.081%20327.267L167.463%20273.856L261.604%20200.833L369.535%20117.114C385.71%20104.568%20408.943%20118.042%20406.086%20138.313Z%22%20fill%3D%22url(%23paint0_radial_11737_4270)%22%2F%3E%20%3Cg%20filter%3D%22url(%23filter0_in_11737_4270)%22%3E%20%3Cpath%20d%3D%22M406.086%20138.313L390.073%20251.904L375.33%20356.49L360.375%20462.578C357.386%20483.783%20329.457%20489.542%20318.323%20471.25L263.799%20381.675C259.744%20375.014%20252.566%20370.887%20244.769%20370.734L111.543%20368.13C90.0053%20367.708%2081.011%20340.408%2098.081%20327.267L167.463%20273.856L261.604%20200.833L369.535%20117.114C385.71%20104.568%20408.943%20118.042%20406.086%20138.313Z%22%20fill%3D%22white%22%20fill-opacity%3D%220.2%22%2F%3E%20%3C%2Fg%3E%20%3Cpath%20d%3D%22M175.863%20145.07L285.619%20178.434L386.673%20209.154L492.136%20241.213C512.277%20247.336%20514.07%20275.152%20494.881%20283.81L389.903%20331.175C382.798%20334.381%20377.823%20340.994%20376.712%20348.709L358.632%20474.322C355.498%20496.094%20326.395%20501.243%20315.981%20481.869L272.926%20401.764L215.319%20297.474L149.274%20177.909C139.376%20159.99%20156.277%20139.116%20175.863%20145.07Z%22%20fill%3D%22url(%23paint1_linear_11737_4270)%22%2F%3E%20%3Cg%20filter%3D%22url(%23filter1_in_11737_4270)%22%3E%20%3Cpath%20d%3D%22M175.758%20144.834L285.703%20178.256L386.933%20209.029L492.578%20241.144C512.754%20247.277%20514.55%20275.142%20495.329%20283.814L390.168%20331.262C383.051%20334.473%20378.067%20341.098%20376.955%20348.826L358.843%20474.657C355.704%20496.467%20326.551%20501.625%20316.119%20482.217L272.988%20401.973L215.282%20297.503L149.123%20177.73C139.207%20159.78%20156.138%20138.87%20175.758%20144.834Z%22%20fill%3D%22white%22%20fill-opacity%3D%220.2%22%2F%3E%20%3C%2Fg%3E%20%3C%2Fg%3E%20%3Cdefs%3E%20%3Cfilter%20id%3D%22filter0_in_11737_4270%22%20x%3D%2285.1802%22%20y%3D%22108.296%22%20width%3D%22325.114%22%20height%3D%22377.886%22%20filterUnits%3D%22userSpaceOnUse%22%20color-interpolation-filters%3D%22sRGB%22%3E%20%3CfeFlood%20flood-opacity%3D%220%22%20result%3D%22BackgroundImageFix%22%2F%3E%20%3CfeBlend%20mode%3D%22normal%22%20in%3D%22SourceGraphic%22%20in2%3D%22BackgroundImageFix%22%20result%3D%22shape%22%2F%3E%20%3CfeColorMatrix%20in%3D%22SourceAlpha%22%20type%3D%22matrix%22%20values%3D%220%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%20127%200%22%20result%3D%22hardAlpha%22%2F%3E%20%3CfeOffset%2F%3E%20%3CfeGaussianBlur%20stdDeviation%3D%2211.4%22%2F%3E%20%3CfeComposite%20in2%3D%22hardAlpha%22%20operator%3D%22arithmetic%22%20k2%3D%22-1%22%20k3%3D%221%22%2F%3E%20%3CfeColorMatrix%20type%3D%22matrix%22%20values%3D%220%200%200%200%201%200%200%200%200%201%200%200%200%200%201%200%200%200%201%200%22%2F%3E%20%3CfeBlend%20mode%3D%22normal%22%20in2%3D%22shape%22%20result%3D%22effect1_innerShadow_11737_4270%22%2F%3E%20%3CfeTurbulence%20type%3D%22fractalNoise%22%20baseFrequency%3D%223.3601412773132324%203.3601412773132324%22%20stitchTiles%3D%22stitch%22%20numOctaves%3D%223%22%20result%3D%22noise%22%20seed%3D%222742%22%20%2F%3E%20%3CfeColorMatrix%20in%3D%22noise%22%20type%3D%22luminanceToAlpha%22%20result%3D%22alphaNoise%22%20%2F%3E%20%3CfeComponentTransfer%20in%3D%22alphaNoise%22%20result%3D%22coloredNoise1%22%3E%20%3CfeFuncA%20type%3D%22discrete%22%20tableValues%3D%220%200%200%200%200%200%200%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%20%22%2F%3E%20%3C%2FfeComponentTransfer%3E%20%3CfeComposite%20operator%3D%22in%22%20in2%3D%22effect1_innerShadow_11737_4270%22%20in%3D%22coloredNoise1%22%20result%3D%22noise1Clipped%22%20%2F%3E%20%3CfeFlood%20flood-color%3D%22rgba(255%2C%20255%2C%20255%2C%200.25)%22%20result%3D%22color1Flood%22%20%2F%3E%20%3CfeComposite%20operator%3D%22in%22%20in2%3D%22noise1Clipped%22%20in%3D%22color1Flood%22%20result%3D%22color1%22%20%2F%3E%20%3CfeMerge%20result%3D%22effect2_noise_11737_4270%22%3E%20%3CfeMergeNode%20in%3D%22effect1_innerShadow_11737_4270%22%20%2F%3E%20%3CfeMergeNode%20in%3D%22color1%22%20%2F%3E%20%3C%2FfeMerge%3E%20%3C%2Ffilter%3E%20%3Cfilter%20id%3D%22filter1_in_11737_4270%22%20x%3D%22142.226%22%20y%3D%22139.821%22%20width%3D%22383.68%22%20height%3D%22371.566%22%20filterUnits%3D%22userSpaceOnUse%22%20color-interpolation-filters%3D%22sRGB%22%3E%20%3CfeFlood%20flood-opacity%3D%220%22%20result%3D%22BackgroundImageFix%22%2F%3E%20%3CfeBlend%20mode%3D%22normal%22%20in%3D%22SourceGraphic%22%20in2%3D%22BackgroundImageFix%22%20result%3D%22shape%22%2F%3E%20%3CfeColorMatrix%20in%3D%22SourceAlpha%22%20type%3D%22matrix%22%20values%3D%220%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%20127%200%22%20result%3D%22hardAlpha%22%2F%3E%20%3CfeOffset%20dx%3D%2217.1297%22%20dy%3D%2217.1297%22%2F%3E%20%3CfeGaussianBlur%20stdDeviation%3D%2210.2778%22%2F%3E%20%3CfeComposite%20in2%3D%22hardAlpha%22%20operator%3D%22arithmetic%22%20k2%3D%22-1%22%20k3%3D%221%22%2F%3E%20%3CfeColorMatrix%20type%3D%22matrix%22%20values%3D%220%200%200%200%201%200%200%200%200%201%200%200%200%200%201%200%200%200%200.8%200%22%2F%3E%20%3CfeBlend%20mode%3D%22normal%22%20in2%3D%22shape%22%20result%3D%22effect1_innerShadow_11737_4270%22%2F%3E%20%3CfeTurbulence%20type%3D%22fractalNoise%22%20baseFrequency%3D%223.3543248176574707%203.3543248176574707%22%20stitchTiles%3D%22stitch%22%20numOctaves%3D%223%22%20result%3D%22noise%22%20seed%3D%222742%22%20%2F%3E%20%3CfeColorMatrix%20in%3D%22noise%22%20type%3D%22luminanceToAlpha%22%20result%3D%22alphaNoise%22%20%2F%3E%20%3CfeComponentTransfer%20in%3D%22alphaNoise%22%20result%3D%22coloredNoise1%22%3E%20%3CfeFuncA%20type%3D%22discrete%22%20tableValues%3D%220%200%200%200%200%200%200%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%201%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%200%20%22%2F%3E%20%3C%2FfeComponentTransfer%3E%20%3CfeComposite%20operator%3D%22in%22%20in2%3D%22effect1_innerShadow_11737_4270%22%20in%3D%22coloredNoise1%22%20result%3D%22noise1Clipped%22%20%2F%3E%20%3CfeFlood%20flood-color%3D%22rgba(255%2C%20255%2C%20255%2C%200.25)%22%20result%3D%22color1Flood%22%20%2F%3E%20%3CfeComposite%20operator%3D%22in%22%20in2%3D%22noise1Clipped%22%20in%3D%22color1Flood%22%20result%3D%22color1%22%20%2F%3E%20%3CfeMerge%20result%3D%22effect2_noise_11737_4270%22%3E%20%3CfeMergeNode%20in%3D%22effect1_innerShadow_11737_4270%22%20%2F%3E%20%3CfeMergeNode%20in%3D%22color1%22%20%2F%3E%20%3C%2FfeMerge%3E%20%3C%2Ffilter%3E%20%3CradialGradient%20id%3D%22paint0_radial_11737_4270%22%20cx%3D%220%22%20cy%3D%220%22%20r%3D%221%22%20gradientTransform%3D%22matrix(107%20-161%20-199.643%20-160.465%20291.997%20274.001)%22%20gradientUnits%3D%22userSpaceOnUse%22%3E%20%3Cstop%20offset%3D%220.0271599%22%20stop-color%3D%22white%22%20stop-opacity%3D%220%22%2F%3E%20%3Cstop%20offset%3D%220.461067%22%20stop-color%3D%22%239CBAFF%22%20stop-opacity%3D%220.468975%22%2F%3E%20%3Cstop%20offset%3D%220.874281%22%20stop-color%3D%22%232C6BFF%22%2F%3E%20%3C%2FradialGradient%3E%20%3ClinearGradient%20id%3D%22paint1_linear_11737_4270%22%20x1%3D%22445.529%22%20y1%3D%22392.001%22%20x2%3D%22142.189%22%20y2%3D%22224.927%22%20gradientUnits%3D%22userSpaceOnUse%22%3E%20%3Cstop%20stop-color%3D%22%23004DFD%22%2F%3E%20%3Cstop%20offset%3D%220.88515%22%20stop-color%3D%22%23D095FE%22%2F%3E%20%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23D5BDFB%22%2F%3E%20%3C%2FlinearGradient%3E%20%3CclipPath%20id%3D%22clip0_11737_4270%22%3E%20%3Crect%20width%3D%22570%22%20height%3D%22570%22%20fill%3D%22white%22%20transform%3D%22matrix(-1%200%200%201%20570%200)%22%2F%3E%20%3C%2FclipPath%3E%20%3C%2Fdefs%3E%20%3C%2Fsvg%3E";
		//#endregion
		//#region src/client/AstudioComposerBadge.tsx
		/**
		* Composer credit badge: a compact icon in the input toolbar that opens the
		* account's live point pools.
		*
		* It rides `conversation.input.right`, the composer seat next to the model
		* selector — the same place the other provider bundles put their account chip.
		*
		* The badge does not poll. Nothing is fetched until the popover opens, so a
		* conversation that never asks for points costs no upstream calls; the popover
		* holds a manual refresh for when the user wants a fresh figure.
		*/
		/** Read the status route once, and only the points out of it. */
		async function fetchPoints(signal) {
			const response = await fetch(`${ASTUDIO_STATUS_PATH}?refresh=1`, {
				headers: { accept: "application/json" },
				credentials: "same-origin",
				...signal === void 0 ? {} : { signal }
			});
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const value = await response.json().catch(() => void 0);
			if (value === void 0) throw new Error("empty response");
			if (value.status !== "signed-in") return void 0;
			if (value.points === void 0) throw new Error(value.pointsError ?? "no points");
			return {
				general: value.points.general,
				spark: value.points.spark,
				...value.todayUsage === void 0 ? {} : { todayUsage: value.todayUsage },
				...value.points.updatedAt === void 0 ? {} : { updatedAt: value.points.updatedAt }
			};
		}
		function formatNumber(value) {
			return new Intl.NumberFormat(void 0).format(value);
		}
		function formatTime(ms) {
			return new Intl.DateTimeFormat(void 0, { timeStyle: "short" }).format(new Date(ms));
		}
		/** The provider route this plugin registers. */
		const ASTUDIO_PROVIDER_ROUTE = "astudio";
		/** The composer's points icon and its popover. */
		function AstudioComposerBadge({ t, locked, directoryFor, sessionId }) {
			const [open, setOpen] = (0, react.useState)(false);
			const [points, setPoints] = (0, react.useState)(void 0);
			const [busy, setBusy] = (0, react.useState)(false);
			const [error, setError] = (0, react.useState)(void 0);
			const root = (0, react.useRef)(null);
			const panelId = (0, react.useId)();
			const directory = sessionId === void 0 ? void 0 : directoryFor?.(sessionId);
			const mine = (0, react.useSyncExternalStore)((0, react.useCallback)((listener) => directory?.subscribe(listener) ?? (() => void 0), [directory]), (0, react.useCallback)(() => directory?.getSnapshot()?.current?.provider, [directory])) === ASTUDIO_PROVIDER_ROUTE;
			(0, react.useEffect)(() => {
				if (!mine) setOpen(false);
			}, [mine]);
			const load = (0, react.useCallback)(async (signal) => {
				setBusy(true);
				setError(void 0);
				try {
					const value = await fetchPoints(signal);
					if (signal?.aborted === true) return;
					setPoints(value);
					if (value === void 0) setError(t("pointsUnavailable"));
				} catch (failure) {
					if (signal?.aborted === true) return;
					setError(failure instanceof Error ? failure.message : String(failure));
				} finally {
					if (signal?.aborted !== true) setBusy(false);
				}
			}, [t]);
			(0, react.useEffect)(() => {
				if (!open) return;
				const controller = new AbortController();
				load(controller.signal);
				return () => {
					controller.abort();
				};
			}, [open, load]);
			(0, react.useEffect)(() => {
				if (!open) return;
				const onPointerDown = (event) => {
					if (root.current !== null && !root.current.contains(event.target)) setOpen(false);
				};
				const onKeyDown = (event) => {
					if (event.key === "Escape") setOpen(false);
				};
				document.addEventListener("pointerdown", onPointerDown);
				document.addEventListener("keydown", onKeyDown);
				return () => {
					document.removeEventListener("pointerdown", onPointerDown);
					document.removeEventListener("keydown", onKeyDown);
				};
			}, [open]);
			const updatedMs = points?.updatedAt === void 0 ? void 0 : Date.parse(points.updatedAt);
			if (!mine) return null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: CSS.badgeRoot,
				ref: root,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
					type: "button",
					className: open ? `${CSS.badgeButton} ${CSS.badgeButtonOpen}` : CSS.badgeButton,
					"aria-label": t("pointsHeading"),
					"aria-expanded": open,
					"aria-controls": open ? panelId : void 0,
					title: t("pointsHeading"),
					disabled: locked,
					onClick: () => setOpen((value) => !value),
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("img", {
						src: ASTUDIO_ICON_DATA_URI,
						alt: "",
						"aria-hidden": "true",
						style: {
							width: 16,
							height: 16,
							display: "block",
							flex: "none"
						}
					})
				}), open ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: CSS.badgePanel,
					id: panelId,
					role: "dialog",
					"aria-label": t("pointsHeading"),
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: CSS.badgePanelHead,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: CSS.badgePanelTitle,
							children: t("pointsHeading")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: CSS.badgeRefresh,
							"aria-label": t("refresh"),
							title: t("refresh"),
							disabled: busy,
							onClick: () => void load(),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconRefreshOutlineMedium, { className: busy ? CSS.refreshSpin : void 0 })
						})]
					}), error !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: CSS.error,
						children: error
					}) : points === void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: CSS.hint,
						children: busy ? t("loading") : t("pointsUnavailable")
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: CSS.badgeRows,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: CSS.badgeRow,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: CSS.badgeRowLabel,
									children: t("generalPoints")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: CSS.badgeRowValue,
									children: formatNumber(points.general)
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: CSS.badgeRow,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: CSS.badgeRowLabel,
									children: t("sparkPoints")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: CSS.badgeRowValue,
									children: formatNumber(points.spark)
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: `${CSS.badgeRow} ${CSS.badgeRowTotal}`,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: CSS.badgeRowLabel,
									children: t("pointsTotal")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: CSS.badgeRowValue,
									children: formatNumber(points.general + points.spark)
								})]
							}),
							points.todayUsage === void 0 ? null : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: CSS.badgeRow,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: CSS.badgeRowLabel,
									children: t("todayUsage")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: CSS.badgeRowValue,
									children: formatNumber(points.todayUsage.inputTokens + points.todayUsage.outputTokens)
								})]
							})
						]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
						className: CSS.badgeFoot,
						children: [points.todayUsage === void 0 ? null : `${t("callsCount", { count: points.todayUsage.calls })} · `, updatedMs === void 0 || Number.isNaN(updatedMs) ? null : t("updatedAt", { time: formatTime(updatedMs) })]
					})] })]
				}) : null]
			});
		}
		//#endregion
		//#region src/client/locales.ts
		/** Card copy for the AStudio surfaces. */
		const zh = {
			intro: "把 AStudio（讯飞）账号里的模型接进 DSH。微信扫码登录，不需要安装 AStudio 客户端。",
			signedIn: "已登录",
			signedInAs: "已登录 · {account}",
			signedOut: "未登录",
			requestFailed: "请求失败",
			refresh: "刷新",
			refreshing: "刷新中…",
			loading: "读取中…",
			tabPoints: "积分",
			tabModels: "模型",
			pointsHeading: "积分",
			generalPoints: "通用积分",
			generalPointsHint: "全部模型与插件调用",
			sparkPoints: "星火积分",
			sparkPointsHint: "仅星火模型消耗",
			pointsTotal: "合计",
			pointsUnavailable: "暂时读不到积分。",
			pointsError: "积分读取失败：{message}",
			updatedAt: "更新于 {time}",
			todayUsage: "今日用量",
			callsCount: "{count} 次调用",
			expiresAt: "活动积分将于 {time} 到期",
			modelsHeading: "可用模型",
			modelsTag: "{count} 个",
			modelsColId: "模型 id",
			modelsColName: "名称",
			modelsColContext: "上下文",
			modelsColReasoning: "推理档位",
			modelsColImage: "图片",
			modelsColSwitch: "启用",
			switchHidden: "已从模型选择器隐藏",
			switchShown: "在模型选择器中显示",
			switchFailed: "切换失败：{message}",
			modelsSwitchHint: "取消勾选的模型不会出现在模型选择器里，正在使用它的会话不受影响。",
			rateTag: "x{rate}",
			disableModelsHeading: "隐藏模型",
			disableModelsHint: "取消勾选的模型不会出现在模型选择器里，正在使用它的会话不受影响。",
			disableModelsEmpty: "账号还没有返回任何模型。",
			disableModelsCount: "已隐藏 {count} 个",
			rowSignedOut: "先扫码登录，登录后这里会列出账号里的模型。",
			modelsSaved: "已保存",
			saveFailed: "保存失败",
			saving: "保存中…",
			save: "保存",
			badgeDisabled: "已隐藏",
			signInHeading: "微信扫码登录",
			signInHint: "用微信扫码，选一个 AStudio 账号。二维码约一分钟有效。",
			signInStarting: "正在生成二维码…",
			signInWaiting: "等待扫码…",
			signInExpired: "二维码已过期。",
			signInRetry: "重新生成",
			signInSelectAccount: "该微信绑定了多个账号，选一个：",
			signInUnbound: "该微信没有绑定 AStudio 账号。",
			signInNoCredential: "已登录，但这个账号没有可用的模型密钥。",
			signInUnavailable: "登录服务暂时不可用，稍后再试。",
			signInFailed: "登录失败：{message}",
			signInDone: "登录成功",
			pasteHeading: "或用 Cookie 登录",
			pasteHint: "手机号验证码登录的账号也能用。在浏览器登录 agent.xfyun.cn 后，从开发者工具的 Application → Cookies（或任意请求的 Cookie 头）里复制 ssoSessionId 和 account_id 两行，粘贴到下面。",
			pasteLabel: "Cookie",
			pasteSubmit: "使用这份 Cookie 登录",
			pasteBusy: "登录中…",
			pasteMissingFields: "没找到 ssoSessionId 或 account_id，请检查粘贴内容。",
			signOut: "退出登录",
			modelsError: "模型列表读取失败：{message}",
			claimDaily: "领取每日积分",
			claiming: "领取中…",
			claimedToday: "今日已领取",
			claimedAt: "{time} 已领取",
			claimGained: "已领取 +{points}",
			claimFailed: "领取失败：{message}"
		};
		const en = {
			intro: "Brings the models in your AStudio (iFlytek) account into DSH. Sign in by scanning a WeChat QR code; the AStudio app is not required.",
			signedIn: "Signed in",
			signedInAs: "Signed in · {account}",
			signedOut: "Signed out",
			requestFailed: "Request failed",
			refresh: "Refresh",
			refreshing: "Refreshing…",
			loading: "Loading…",
			tabPoints: "Points",
			tabModels: "Models",
			pointsHeading: "Points",
			generalPoints: "General points",
			generalPointsHint: "Every model and plugin call",
			sparkPoints: "Spark points",
			sparkPointsHint: "Spent by Spark models only",
			pointsTotal: "Total",
			pointsUnavailable: "No points reading available.",
			pointsError: "Could not read points: {message}",
			updatedAt: "Updated {time}",
			todayUsage: "Used today",
			callsCount: "{count} calls",
			expiresAt: "Activity points expire {time}",
			modelsHeading: "Available models",
			modelsTag: "{count} models",
			modelsColId: "Model id",
			modelsColName: "Name",
			modelsColContext: "Context",
			modelsColReasoning: "Reasoning",
			modelsColImage: "Images",
			modelsColSwitch: "On",
			switchHidden: "Hidden from the model picker",
			switchShown: "Shown in the model picker",
			switchFailed: "Switch failed: {message}",
			modelsSwitchHint: "Unticked models disappear from the model picker; a session already using one keeps working.",
			rateTag: "x{rate}",
			disableModelsHeading: "Hidden models",
			disableModelsHint: "Unticked models disappear from the model picker; a session already using one keeps working.",
			disableModelsEmpty: "The account has not returned any models yet.",
			disableModelsCount: "{count} hidden",
			rowSignedOut: "Sign in first; this page lists the account’s models once you do.",
			modelsSaved: "Saved",
			saveFailed: "Save failed",
			saving: "Saving…",
			save: "Save",
			badgeDisabled: "Hidden",
			signInHeading: "WeChat QR sign-in",
			signInHint: "Scan with WeChat and pick an AStudio account. The code lasts about a minute.",
			signInStarting: "Minting a QR code…",
			signInWaiting: "Waiting for the scan…",
			signInExpired: "The QR code expired.",
			signInRetry: "New QR code",
			signInSelectAccount: "This WeChat is bound to several accounts; pick one:",
			signInUnbound: "This WeChat is not bound to an AStudio account.",
			signInNoCredential: "Signed in, but this account has no usable model key.",
			signInUnavailable: "Sign-in is unavailable right now. Try again later.",
			signInFailed: "Sign-in failed: {message}",
			signInDone: "Signed in",
			pasteHeading: "Or sign in with a cookie",
			pasteHint: "Works for phone-code accounts too. Sign in to agent.xfyun.cn in a browser, then copy ssoSessionId and account_id from DevTools → Application → Cookies (or from any request’s Cookie header) and paste them below.",
			pasteLabel: "Cookie",
			pasteSubmit: "Sign in with this cookie",
			pasteBusy: "Signing in…",
			pasteMissingFields: "No ssoSessionId or account_id found; check what you pasted.",
			signOut: "Sign out",
			modelsError: "Could not read the model list: {message}",
			claimDaily: "Collect daily points",
			claiming: "Collecting…",
			claimedToday: "Already collected today",
			claimedAt: "Collected at {time}",
			claimGained: "Collected +{points}",
			claimFailed: "Collection failed: {message}"
		};
		//#endregion
		//#region src/client/index.tsx
		/** Stable browser-plugin name. */
		const name = "dsh-connect-astudio-client";
		/**
		* Client services required by the contributions. The slot declarer is named in
		* the package's `dsh.client.inject` list, so cordis has materialized it before
		* this plugin's fiber starts.
		*/
		const inject = ["slots", "locale"];
		const LOCALE_NAMESPACE = "settings.astudio";
		/**
		* Register card copy and the three AStudio surfaces.
		*
		* Each registration is wrapped separately: a DSH slot-API change on one
		* surface degrades to a `console.error` instead of throwing into the loader
		* and taking the provider channel down with it.
		*/
		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(LOCALE_NAMESPACE, {
				zh,
				en
			}), "dsh-connect-astudio: settings copy");
			const t = ctx.locale.bind(LOCALE_NAMESPACE);
			const injected = () => ({ t });
			try {
				ctx.slots.inject("plugins.bundle.config", () => ctx.slots.register({
					name: "plugins.bundle.config",
					key: ASTUDIO_PACKAGE,
					locale: LOCALE_NAMESPACE,
					inject: injected
				}, AstudioPluginPage));
			} catch (error) {
				console.error("[dsh-connect-astudio] bundle configuration page failed to load:", error);
			}
			try {
				ctx.slots.inject("plugins.row.config", () => ctx.slots.register({
					name: "plugins.row.config",
					key: `${ASTUDIO_PACKAGE}#${ASTUDIO_ENTRY_ID}`,
					locale: LOCALE_NAMESPACE,
					inject: injected
				}, AstudioRowConfig));
			} catch (error) {
				console.error("[dsh-connect-astudio] row configuration page failed to load:", error);
			}
			try {
				ctx.inject(["slots", "modelDirectories"], (scope) => {
					const directories = scope.modelDirectories;
					scope.slots.inject("conversation.input.right", () => scope.slots.register({
						name: "conversation.input.right",
						id: "dsh-connect-astudio:points",
						order: 100,
						locale: LOCALE_NAMESPACE,
						inject: () => ({
							...injected(),
							...directories === void 0 ? {} : { directoryFor: (sessionId) => directories.directoryFor(sessionId).store }
						})
					}, AstudioComposerBadge));
				});
			} catch (error) {
				console.error("[dsh-connect-astudio] composer points badge failed to load:", error);
			}
		}
		//#endregion
		exports.AstudioPluginPage = AstudioPluginPage;
		exports.apply = apply;
		exports.inject = inject;
		exports.name = name;
		return module.exports;
	}
});
