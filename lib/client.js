window.__ModuleLoader__.load({
  id: "dsh-multi-window",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
    let react = require("react");
    let react_jsx_runtime = require("react/jsx-runtime");
    let primitives = require("@deepseek-ai/dsh-client-ui-primitives");
    /** Dictionary namespace owned by this plugin. */
    const NS = "multi-window";
    /** The Chinese dictionary is the key-set source of truth; English mirrors it. */
    const zh = {
      "menu.openInWindow": "在独立窗口中打开",
      "menu.openInFocus": "在专注小窗中打开",
      "focus.button": "多窗口",
      "focus.focusButton": "专注小窗",
      "focus.close": "关闭",
      "env.action": "环境",
      "env.windowSuffix": "环境",
      "menu.openEnv": "在独立小窗中打开环境",
      "l2.more": "更多操作",
      "l2.section.view": "视图",
      "l2.section.tools": "工具",
      "l2.section.window": "窗口",
      "l2.view.chat": "对话",
      "l2.view.trace": "轨迹",
      "l2.view.stats": "统计",
      "l2.undo": "撤销",
      "l2.redo": "重做",
      "l2.snapshot": "创建快照",
      "l2.snapshots": "快照管理…",
      "l2.mode": "切换模式…",
      "l2.sessionMenu": "会话操作…",
      "l2.openFull": "在完整多窗口中打开",
      "l2.openEnv": "在独立小窗中打开环境",
      "l2.envRunning": "有后台任务在运行",
      "sidebar.open": "打开侧边栏",
      "sidebar.close": "收起侧边栏",
      "setting.remember.title": "记住多窗口工作台",
      "setting.remember.desc": "退出后保留已打开的专注小窗、环境小窗及其位置和大小，下次启动时自动恢复。",
      "setting.remember.error": "保存失败，请重试。",
      "toast.openFailed": "无法打开专注小窗，请稍后再试",
      "toast.focusFailed": "找不到要打开的页面，请关闭后重试"
    };
    const en = {
      "menu.openInWindow": "Open in new window",
      "menu.openInFocus": "Open in focus window",
      "focus.button": "New window",
      "focus.focusButton": "Focus window",
      "focus.close": "Close",
      "env.action": "Environment",
      "env.windowSuffix": "Environment",
      "menu.openEnv": "Open Environment in separate window",
      "l2.more": "More actions",
      "l2.section.view": "View",
      "l2.section.tools": "Tools",
      "l2.section.window": "Window",
      "l2.view.chat": "Chat",
      "l2.view.trace": "Trace",
      "l2.view.stats": "Stats",
      "l2.undo": "Undo",
      "l2.redo": "Redo",
      "l2.snapshot": "Create snapshot",
      "l2.snapshots": "Snapshot manager…",
      "l2.mode": "Switch mode…",
      "l2.sessionMenu": "Session actions…",
      "l2.openFull": "Open in full multi-window",
      "l2.openEnv": "Open Environment in separate window",
      "l2.envRunning": "Background work is running",
      "sidebar.open": "Open sidebar",
      "sidebar.close": "Collapse sidebar",
      "setting.remember.title": "Remember multi-window workspace",
      "setting.remember.desc": "Keep open focus and Environment windows, including their positions and sizes, and restore them the next time DeepSeek Harness starts.",
      "setting.remember.error": "Could not save. Try again.",
      "toast.openFailed": "Could not open the focus window. Try again.",
      "toast.focusFailed": "Could not find that page. Close the window and try again."
    };
    /** Exact Fetch route the Node half serves to raise one window. */
    const OPEN_ROUTE = "/api/multi-window.open";
    const SETTINGS_ROUTE = "/api/multi-window.settings";
    const PREFERENCES_ROUTE = "/api/multi-window.preferences";
    const PREFERENCES_REGISTER_ROUTE = "/api/multi-window.preferences.register";
    /**
     * Which keys the bridge may carry is owned by the Host (lib/state.js) and
     * arrives with every preferences snapshot as `rules`: the built-in patterns
     * plus every declaration third-party plugins made through the public
     * window.dshMultiWindow.prefs API. There is no second copy of the built-in
     * list in this bundle any more.
     */
    /** URL hash key carrying the Session a window was opened for. */
    const ANCHOR_KEY = "dsh-window";
    /** How long one window keeps correcting a selection its own boot navigation overwrote. */
    const CORRECT_DEADLINE_MS = 45e3;
    /** Spacing between those corrections. */
    const CORRECT_INTERVAL_MS = 300;
    /** How long the target Session may take to surface in the Session list after boot. */
    const TARGET_WAIT_MS = 45e3;
    /**
     * How long the anchored Session must stay selected before correcting stops.
     *
     * Boot restore awaits Workspace initialization and Session connection, so its
     * overwrite can land well after this window's first switch; stopping at the
     * first match would hand the window straight back to it.
     */
    const CORRECT_HOLD_MS = 10e3;
    /** Current failure notice, or null when the last gesture succeeded or was dismissed. */
    let failure = null;
    let failureSeq = 0;
    const failureListeners = new Set();
    function publishFailure(notice) {
      failure = notice;
      for (const listener of failureListeners) listener();
    }
    function subscribeFailure(listener) {
      failureListeners.add(listener);
      return () => {
        failureListeners.delete(listener);
      };
    }
    function readFailure() {
      return failure;
    }
    /**
     * Show one failed window gesture above the whole shell.
     *
     * The Workspace notice channel renders only the notice kinds its own plugin
     * declares, so a kind owned by this plugin would be dropped without a
     * recipe — the banner is therefore owned here, as the other per-control
     * failure banners in this app are.
     */
    function FailureToast() {
      const notice = react.useSyncExternalStore(subscribeFailure, readFailure);
      if (notice === null) return null;
      return react_jsx_runtime.jsx(primitives.Toast, {
        text: notice.text,
        icon: react_jsx_runtime.jsx(primitives.IconWarningOutlineRegular, {}),
        holdMs: 6e3,
        onDone: () => publishFailure(null)
      }, notice.seq);
    }
    /** Where this window points, or an all-empty record for a plain window. */
    function readAnchor() {
      // rc.4's authentication redirect may drop the URL hash before the client
      // boots. The window preload exposes the original anchor captured from the
      // launching URL; keep the hash fallback for older hosts and plain windows.
      const preloadAnchor = globalThis.dshMultiWindowAnchor;
      if (preloadAnchor !== null && typeof preloadAnchor === "object") {
        const text = (key) => typeof preloadAnchor[key] === "string" ? preloadAnchor[key] : "";
        return {
          session: text("session"),
          panel: text("panel"),
          settings: text("settings"),
          title: text("title"),
          env: preloadAnchor.env === true,
          focus: preloadAnchor.focus === true
        };
      }
      const hash = new URLSearchParams(location.hash.slice(1));
      return {
        session: hash.get(ANCHOR_KEY) ?? "",
        panel: hash.get("dsh-panel") ?? "",
        settings: hash.get("dsh-settings") ?? "",
        title: hash.get("title") ?? "",
        env: hash.get("dsh-env") === "1",
        focus: hash.get("dsh-focus") === "1"
      };
    }
    /** Resolve a slot entry's label (string or thunk) without letting it throw. */
    function resolveSlotLabel(label) {
      try {
        const value = typeof label === "function" ? label() : label;
        return typeof value === "string" ? value.trim() : "";
      } catch {
        return "";
      }
    }
    function slotEntryOptions(entry) {
      return entry && entry.options ? entry.options : entry;
    }
    /** id -> label for one list slot; also label -> id by caller. */
    function slotChoices(ctx, slotName) {
      const rows = [];
      try {
        for (const entry of ctx.slots.entries(slotName) ?? []) {
          const options = slotEntryOptions(entry);
          const id = typeof options?.id === "string" ? options.id : "";
          const label = resolveSlotLabel(options?.label);
          if (id !== "" && label !== "") rows.push({ id, label });
        }
      } catch {}
      return rows;
    }
    function panelLabel(ctx, panelId) {
      const hit = slotChoices(ctx, "sidebar.panellist").find((row) => row.id === panelId);
      return hit?.label ?? panelId;
    }
    /**
     * Select the anchored Session, and keep it selected while this window boots.
     *
     * The main view retains Sessions and retaining an id the list has not pulled
     * yet throws, so the first `ready` snapshot holding the id is the first legal
     * moment to navigate. An id the Host never lists — the Session was deleted
     * while the window loaded — is dropped without a dialog.
     *
     * Selecting once is not enough. A window raised by the row action carries no
     * stored selection, so boot navigation restores a default Workspace Session
     * *after* this window's first switch and overwrites it; the correction
     * therefore repeats while the anchored id is not selected. It stops as soon
     * as the target has held for CORRECT_HOLD_MS, on the first real user gesture
     * — a deliberate switch must never be taken back — and at
     * CORRECT_DEADLINE_MS regardless, so a window that can never hold the target
     * gives up quietly instead of fighting forever.
     */
    function followAnchor(ctx, sessionId) {
      const sessions = ctx.get("sessions");
      const workspace = ctx.get("uiWorkspace");
      console.info(`multi-window: waiting for anchored session ${sessionId}`);
      /** When this window began waiting; bounds both list discovery and corrections. */
      const waitStartedAt = Date.now();
      let unsubList;
      let unsubSelection;
      let timer;
      let done = false;
      /** The list has surfaced the id, so switching to it is legal now. */
      let armed = false;
      /** When the anchored id last became the selection, if it currently is. */
      let stableSince;
      let startedAt = 0;
      let running = false;
      /** Only a gesture after the first successful anchor may stop the corrections. */
      let yieldAttached = false;
      const release = () => {
        if (timer !== void 0) clearTimeout(timer);
        timer = void 0;
        unsubList?.();
        unsubList = void 0;
        unsubSelection?.();
        unsubSelection = void 0;
      };
      const yieldToReader = () => {
        finish();
      };
      const detachYield = () => {
        if (!yieldAttached || typeof document === "undefined") return;
        yieldAttached = false;
        document.removeEventListener("pointerdown", yieldToReader, { capture: true });
        document.removeEventListener("keydown", yieldToReader, { capture: true });
      };
      const attachYield = () => {
        if (yieldAttached || typeof document === "undefined") return;
        yieldAttached = true;
        document.addEventListener("pointerdown", yieldToReader, { capture: true, once: true });
        document.addEventListener("keydown", yieldToReader, { capture: true, once: true });
      };
      const finish = () => {
        if (done) return;
        done = true;
        detachYield();
        release();
      };
      const schedule = () => {
        if (done) return;
        if (timer !== void 0) clearTimeout(timer);
        timer = setTimeout(step, CORRECT_INTERVAL_MS);
      };
      const selected = () => workspace.selection.getSnapshot().sessionId === sessionId;
      const step = () => {
        if (done || running || !armed) return;
        running = true;
        try {
          const now = Date.now();
          if (selected()) {
            // The anchor has landed at least once. From now on a pointerdown or
            // keydown is the reader choosing something else; do not fight it.
            attachYield();
            if (stableSince === void 0) stableSince = now;
            // A match that has held long enough is settled; the deadline also
            // ends it, so a window never corrects for longer than its budget.
            if (now - stableSince >= CORRECT_HOLD_MS || now - startedAt >= CORRECT_DEADLINE_MS) {
              finish();
              return;
            }
          } else {
            stableSince = void 0;
            if (now - startedAt >= CORRECT_DEADLINE_MS) {
              console.warn(`multi-window: could not hold session ${sessionId} selected`);
              finish();
              return;
            }
            workspace.openSession(sessionId);
          }
        } catch (error) {
          console.warn(`multi-window: cannot open session ${sessionId}`, error);
          finish();
          return;
        } finally {
          running = false;
        }
        schedule();
      };
      const arm = () => {
        if (done || armed) return;
        const list = sessions.list.getSnapshot();
        if (list.phase !== "ready") return;
        if (list.byId[sessionId] === void 0) {
          // A just-created Session can be absent from the first ready list
          // snapshot. Keep listening for it instead of giving up immediately.
          if (Date.now() - waitStartedAt < TARGET_WAIT_MS) return;
          console.warn(`multi-window: unknown session ${sessionId}`);
          finish();
          return;
        }
        armed = true;
        startedAt = Date.now();
        // The list gate is done; from here the selection is what has to be watched.
        unsubList?.();
        unsubList = void 0;
        step();
      };
      // A boot overwrite is one `selection.set`, so react to it instead of waiting
      // for the next tick; `running` keeps the switch made from inside `step` from
      // re-entering it.
      unsubSelection = workspace.selection.subscribe(() => {
        if (armed && !selected()) step();
      });
      unsubList = sessions.list.subscribe(arm);
      // A store may call back before handing back its disposer, in which case the
      // release inside `arm` ran too early; this settles the subscription either way.
      if (armed) {
        unsubList();
        unsubList = void 0;
      }
      arm();
      return () => {
        finish();
        detachYield();
      };
    }
    const FOCUS_STYLE_ID = "dsh-multi-window-focus-style";
    const FOCUS_CSS = `
html[data-dsh-multi-window-focus] body { overflow-x: hidden; }
html[data-dsh-mw-focus-sidebar-tier] [data-sidebar-toggle] { visibility: hidden !important; pointer-events: none !important; }
html[data-dsh-mw-focus-sidebar-tier="hidden"] [data-dsh-mw-focus-sidebar-frame][data-sidebar-collapsed] { grid-template-columns: 0px minmax(0px, 1fr) 0px !important; }
html[data-dsh-mw-focus-sidebar-tier="hidden"] header[data-dsh-mw-l2-header] { padding-left: 52px !important; box-sizing: border-box; }
.dsh-mw-focus-sidebar-toggle { position: fixed; top: 18px; left: 10px; z-index: 45; display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 0; border: 0; border-radius: var(--dsw-radius-sm, 6px); background: transparent; color: var(--dsw-alias-label-secondary, inherit); cursor: pointer; -webkit-app-region: no-drag; }
.dsh-mw-focus-sidebar-toggle[hidden] { display: none !important; }
.dsh-mw-focus-sidebar-toggle:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, .12)); color: var(--dsw-alias-label-primary, inherit); }
.dsh-mw-focus-sidebar-toggle:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4d6bfe)); outline-offset: -2px; }
.dsh-mw-focus-sidebar-toggle > svg { width: 18px; height: 18px; display: block; }
[data-dsh-mw-focus-frame] { grid-template-columns: 0px minmax(0, 1fr) 0px !important; }
[data-dsh-mw-focus-hidden] { display: none !important; }
.dsh-mw-focus-button { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.28)); border-radius: 8px; background: var(--dsw-alias-bg-base, transparent); color: var(--dsw-alias-label-secondary, inherit); font: inherit; font-size: 12px; line-height: 1; cursor: pointer; white-space: nowrap; }
.dsh-mw-focus-button:hover { background: var(--dsw-alias-bg-hover, rgba(127,127,127,.12)); }
.dsh-mw-focus-button:focus-visible { outline: 2px solid var(--dsw-alias-focus, #4d6bfe); outline-offset: 1px; }
.dsh-mw-focus-actions { display: inline-flex; align-items: center; gap: 6px; }
.dsh-mw-panel-focus-actions { position: fixed; top: 12px; right: 16px; z-index: 40; }
.dsh-mw-focus-settings { position: fixed; inset: 0; z-index: 2147480000; display: flex; flex-direction: column; background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary, inherit); pointer-events: auto; }
.dsh-mw-focus-settings-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 44px; padding: 0 16px; border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.25)); font-weight: 600; flex: none; }
.dsh-mw-focus-settings-title { font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsh-mw-focus-settings-body { flex: 1; min-height: 0; overflow: auto; }
.dsh-mw-focus-settings-close { border: 0; background: transparent; color: inherit; cursor: pointer; font: inherit; padding: 4px 8px; border-radius: 6px; opacity: .75; }
.dsh-mw-focus-settings-close:hover { opacity: 1; background: var(--dsw-alias-bg-hover, rgba(127,127,127,.12)); }
.dsh-mw-session-focus-action { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; margin: -4px; border: none; border-radius: var(--dsw-radius-xs, 6px); padding: 0; background: transparent; cursor: pointer; color: var(--dsw-alias-label-tertiary, inherit); }
.dsh-mw-session-focus-action > svg { width: 14px; height: 14px; }
.dsh-mw-session-focus-action:focus-visible { outline-offset: -2px; }
@media (hover: hover) { .dsh-mw-session-focus-action:hover { color: var(--dsw-alias-label-primary, inherit); } }
[data-dsh-mw-panel-entry]:not([data-dsh-mw-panel-rail]) [data-dsh-mw-panel-row] { padding-right: 38px !important; }
[data-dsh-mw-panel-entry="with-unpin"]:not([data-dsh-mw-panel-rail]) [data-dsh-mw-panel-row] { padding-right: 66px !important; }
.dsh-mw-panel-focus-action { position: absolute; top: 2px; right: 0; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--dsw-radius-sm, 6px); background: transparent; color: var(--dsw-alias-label-caption, inherit); cursor: pointer; opacity: 0; pointer-events: none; }
[data-dsh-mw-panel-entry="with-unpin"] .dsh-mw-panel-focus-action { right: 28px; }
[data-dsh-mw-panel-entry]:not([data-dsh-mw-panel-rail]):hover > .dsh-mw-panel-focus-action,
[data-dsh-mw-panel-entry]:not([data-dsh-mw-panel-rail]):has(:focus-visible) > .dsh-mw-panel-focus-action { opacity: 1; pointer-events: auto; }
.dsh-mw-panel-focus-action:hover { color: var(--dsw-alias-label-primary, inherit); }
.dsh-mw-panel-focus-action:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4d6bfe)); outline-offset: -2px; }
.dsh-mw-panel-focus-action > svg { width: 14px; height: 14px; display: block; }
/* More menu rows: same hover quick action as pinned sidebar panel rows. */
[data-dsh-mw-more-row] { position: relative; }
[data-dsh-mw-more-row] > div:first-child > button { padding-right: 56px !important; }
.dsh-mw-more-focus-action { position: absolute; right: 30px; top: 50%; transform: translateY(-50%); z-index: 1; display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; padding: 0; border: 0; border-radius: var(--dsw-radius-sm, 6px); background: transparent; color: var(--dsw-alias-label-tertiary, inherit); cursor: pointer; opacity: 0; pointer-events: none; }
.dsh-mw-more-focus-action > svg { width: 14px; height: 14px; display: block; }
@media (hover: hover) {
  [data-dsh-mw-more-row]:hover > .dsh-mw-more-focus-action,
  html[data-input-modality='keyboard'] [data-dsh-mw-more-row]:focus-within > .dsh-mw-more-focus-action { opacity: 1; pointer-events: auto; }
  .dsh-mw-more-focus-action:hover { color: var(--dsw-alias-label-primary, inherit); background: var(--dsw-alias-interactive-bg-hover, transparent); }
}
.dsh-mw-more-focus-action:focus-visible { opacity: 1; pointer-events: auto; color: var(--dsw-alias-label-primary, inherit); outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4d6bfe)); outline-offset: -2px; }
/* General Settings > Interaction & shortcuts: official row dimensions and switch. */
.dsh-mw-setting-row { display: flex; align-items: center; justify-content: space-between; gap: 24px; padding: 16px 0; border-bottom: 0.5px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-primary); }
.dsh-mw-setting-title { font-size: 14px; line-height: 20px; color: var(--dsw-alias-label-primary); }
.dsh-mw-setting-desc { margin-top: 4px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
.dsh-mw-setting-error { margin-top: 4px; color: var(--dsw-alias-state-error-primary, #d84a4a); font-size: 12px; line-height: 18px; }
.dsh-mw-switch { box-sizing: border-box; position: relative; flex: 0 0 auto; width: 36px; height: 20px; padding: 2px; border: 0; border-radius: 999px; background: var(--dsw-alias-border-l3); cursor: pointer; }
.dsh-mw-switch[aria-checked="true"] { background: var(--dsw-alias-brand-primary); }
.dsh-mw-switch:disabled { cursor: default; opacity: 0.5; }
.dsh-mw-switch:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4d6bfe)); outline-offset: 2px; }
.dsh-mw-switch-thumb { display: block; width: 16px; height: 16px; border-radius: 50%; background: var(--dsw-alias-label-primary-foreground); transition: transform 120ms ease; }
.dsh-mw-switch[aria-checked="false"] .dsh-mw-switch-thumb { background: var(--dsw-alias-switch-thumb); }
.dsh-mw-switch[aria-checked="true"] .dsh-mw-switch-thumb { transform: translateX(16px); }
/* ---- detached Environment window (panel-only renderer) ---- */
html[data-dsh-multi-window-env] { background: var(--dsw-alias-bg-layer-1, #f7f9fc) !important; }
html[data-dsh-multi-window-env] body { overflow: hidden !important; }
html[data-dsh-multi-window-env] [data-dsh-mw-env-hidden] { display: none !important; }
html[data-dsh-multi-window-env] [data-session-panel-probe] { position: fixed !important; top: 0 !important; left: 0 !important; right: auto !important; display: block !important; width: 1px !important; min-width: 1px !important; max-width: 1px !important; height: 1px !important; visibility: hidden !important; pointer-events: none !important; }
html[data-dsh-multi-window-env] [data-session-panel] { position: fixed !important; inset: 0 !important; width: 100vw !important; min-width: 0 !important; max-width: none !important; max-height: none !important; height: 100vh !important; margin: 0 !important; z-index: 2147480000 !important; box-sizing: border-box !important; padding: 8px 12px 10px 14px !important; border: 0 !important; border-radius: 0 !important; background: var(--dsw-alias-bg-layer-1, #f7f9fc) !important; box-shadow: none !important; overflow-y: auto !important; overscroll-behavior: contain !important; scrollbar-gutter: stable !important; }
html[data-dsh-multi-window-env] [data-session-panel-motion] { animation: none !important; }
html[data-dsh-multi-window-env] button[aria-label*="NodeJS"], html[data-dsh-multi-window-env] button[aria-label*="Host CPU"] { display: none !important; }
/* ---- L2 conversation focus window: compact header controls ---- */
html[data-dsh-multi-window-conversation-l2] [data-slot="conversation.session.header.actions"],
html[data-dsh-multi-window-conversation-l2] [data-slot="conversation.session.header.utilities"],
html[data-dsh-multi-window-conversation-l2] [data-dsh-mw-l2-hidden] { display: none !important; }
html[data-dsh-multi-window-conversation-l2] button[aria-label*="NodeJS"] { display: none !important; }
header[data-dsh-mw-l2-header] { position: relative !important; }
.dsh-mw-l2-bar { position: absolute; top: 8px; right: 12px; z-index: 35; display: inline-flex; align-items: center; gap: 6px; pointer-events: auto; -webkit-app-region: no-drag; font-family: inherit; }
.dsh-mw-l2-button { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; min-width: 30px; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.28)); border-radius: 9px; background: var(--dsw-alias-bg-base, transparent); color: var(--dsw-alias-label-secondary, inherit); font: inherit; font-size: 13px; line-height: 1; cursor: pointer; white-space: nowrap; -webkit-app-region: no-drag; }
.dsh-mw-l2-button:hover { background: var(--dsw-alias-bg-hover, rgba(127,127,127,.12)); color: var(--dsw-alias-label-primary, inherit); }
.dsh-mw-l2-button:focus-visible { outline: 2px solid var(--dsw-alias-focus, #4d6bfe); outline-offset: 1px; }
.dsh-mw-l2-more { padding: 0 8px; font-size: 19px; letter-spacing: 1px; }
.dsh-mw-l2-env-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-business-primary, #4d6bfe); display: none; flex: none; }
.dsh-mw-l2-env[data-running] .dsh-mw-l2-env-dot { display: inline-block; }
.dsh-mw-l2-menu { position: absolute; top: calc(100% + 8px); right: 0; width: 260px; padding: 8px; box-sizing: border-box; border-radius: 14px; border: 1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.25)); background: var(--dsw-alias-bg-layer-1, #fff); color: var(--dsw-alias-label-primary, #111); box-shadow: 0 14px 38px rgba(0,0,0,.22); font: inherit; font-size: 13px; z-index: 50; }
.dsh-mw-l2-menu[hidden] { display: none !important; }
.dsh-mw-l2-section { padding: 6px 10px 4px; font-size: 11px; font-weight: 600; letter-spacing: .04em; color: var(--dsw-alias-label-tertiary, #8b95a6); }
.dsh-mw-l2-item { display: flex; align-items: center; gap: 8px; width: 100%; box-sizing: border-box; border: 0; border-radius: 9px; background: transparent; color: inherit; font: inherit; font-size: 13px; line-height: 1.2; padding: 8px 10px; text-align: left; cursor: pointer; }
.dsh-mw-l2-item:hover { background: var(--dsw-alias-bg-hover, rgba(127,127,127,.12)); }
.dsh-mw-l2-item[data-active] { color: var(--dsw-alias-state-business-primary, #2563eb); font-weight: 600; }
.dsh-mw-l2-item[disabled] { opacity: .45; cursor: default; }
.dsh-mw-l2-check { margin-left: auto; opacity: .85; font-size: 12px; }
.dsh-mw-l2-sep { height: 1px; margin: 6px 4px; background: var(--dsw-alias-border-l2, rgba(127,127,127,.2)); }
`;
    function ensureFocusStyles() {
      // Each plugin lifetime owns its own style element, so a hot reload cannot
      // leave a new instance without CSS when the old cleanup removes its node.
      const style = document.createElement("style");
      style.setAttribute("data-dsh-multi-window-style", FOCUS_STYLE_ID);
      style.textContent = FOCUS_CSS;
      document.head.appendChild(style);
      return () => style.remove();
    }
    /**
     * Panel-only shell for the detached Environment window.
     *
     * Leave only the central page plus the overlay layer of the app frame.
     * The app's frame is a stable data hook (`[data-shell-overlay]`'s parent).
     * Sidebar, right column, bottom row and drag handles are direct children;
     * the centre column is the remaining child that holds the active page.
     * We tag rather than restyle nodes so React may rerender contents freely.
     * Ordinary focus windows no longer use this hide-all shell: they keep the
     * official sidebar and start it in its official collapsed state.
     */
    function installPanelOnlyFocusShell(anchor) {
      const html = document.documentElement;
      html.setAttribute("data-dsh-multi-window-focus", "");
      console.info(`multi-window: focus shell (${anchor.panel !== "" ? "panel:" + anchor.panel : anchor.settings !== "" ? "settings:" + anchor.settings : "session:" + anchor.session})`);
      let frame = null;
      let observer = null;
      let raf = 0;
      let interval = 0;
      let resizeHandler = null;
      const apply = () => {
        const overlay = document.querySelector("[data-shell-overlay]");
        const next = overlay instanceof Element ? overlay.parentElement : null;
        if (next === null) return;
        if (next !== frame) {
          if (frame !== null) {
            frame.removeAttribute("data-dsh-mw-focus-frame");
            for (const child of frame.children) child.removeAttribute("data-dsh-mw-focus-hidden");
            observer?.disconnect();
            observer = null;
            if (resizeHandler !== null) window.removeEventListener("resize", resizeHandler);
            resizeHandler = null;
          }
          frame = next;
          frame.setAttribute("data-dsh-mw-focus-frame", "");
          observer = new MutationObserver(schedule);
          observer.observe(frame, { childList: true });
          resizeHandler = schedule;
          window.addEventListener("resize", resizeHandler);
        }
        const children = [...frame.children];
        const overlayChild = children.find((el) => el === overlay || el.contains(overlay)) ?? overlay;
        const candidates = [];
        for (const child of children) {
          if (child === overlayChild) continue;
          if (child.matches("[data-rightbar-col], [data-shell-bottom], [data-shell-leading], [data-sidebar-mask], [data-side]")) continue;
          if (child.querySelector("[data-sidebar-scrollport]")) continue;
          candidates.push(child);
        }
        let center = candidates.find((el) => el.querySelector("[data-global-panel], [data-conversation-header-corner], [data-conversation-tabs]"));
        if (center === undefined && candidates.length > 0) {
          center = candidates.reduce((best, el) => el.getBoundingClientRect().width > best.getBoundingClientRect().width ? el : best, candidates[0]);
        }
        for (const child of children) {
          if (child === overlayChild || child === center) child.removeAttribute("data-dsh-mw-focus-hidden");
          else child.setAttribute("data-dsh-mw-focus-hidden", "");
        }
      };
      const schedule = () => {
        if (raf !== 0) return;
        raf = requestAnimationFrame(() => { raf = 0; apply(); });
      };
      schedule();
      interval = setInterval(schedule, 700);
      return () => {
        clearInterval(interval);
        if (raf !== 0) cancelAnimationFrame(raf);
        observer?.disconnect();
        if (resizeHandler !== null) window.removeEventListener("resize", resizeHandler);
        if (frame !== null) {
          frame.removeAttribute("data-dsh-mw-focus-frame");
          for (const child of frame.children) child.removeAttribute("data-dsh-mw-focus-hidden");
        }
        html.removeAttribute("data-dsh-multi-window-focus");
      };
    }
    const FOCUS_SIDEBAR_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="2"/><path d="M5.8 2.9v10.2"/></svg>';
    /**
     * Focus-window sidebar tiers built on the official layout.
     *
     * The sidecar runs as a web page (no desktop window-caption row), so the
     * official collapsed state is a 56px icon rail instead of the main
     * window's fully hidden column. For focus windows we keep the official
     * sidebar DOM and state, but present two compact tiers:
     *   hidden (default): the entire rail is collapsed out of the grid;
     *   rail: the official collapsed icon rail is shown as the "expanded"
     *         tier, with one small official-style toggle at the top-left.
     * The official shortcut can still expand the full official sidebar; when
     * that happens the custom tier steps aside and its toggle disappears.
     */
    function installFocusSidebarTier(ctx, t) {
      console.info("multi-window: installing focus sidebar tiers (hidden / official rail)");
      const html = document.documentElement;
      let disposed = false;
      let phase = "waiting";
      let toggleRequested = false;
      let frame = null;
      let frameObserver = null;
      let button = null;
      let timer;
      let attempts = 0;
      const stop = () => {
        if (timer !== undefined) clearTimeout(timer);
        timer = undefined;
      };
      const updateButton = () => {
        if (button === null) return;
        const hidden = phase === "external";
        button.hidden = hidden;
        const label = phase === "hidden" ? t("sidebar.open") : t("sidebar.close");
        button.title = label;
        button.setAttribute("aria-label", label);
        button.setAttribute("aria-expanded", phase === "rail" ? "true" : "false");
      };
      const applyTier = (next) => {
        if (disposed) return;
        phase = next;
        if (next === "external") html.removeAttribute("data-dsh-mw-focus-sidebar-tier");
        else html.setAttribute("data-dsh-mw-focus-sidebar-tier", next);
        updateButton();
      };
      const ensureButton = () => {
        if (button !== null) return;
        button = document.createElement("button");
        button.type = "button";
        button.className = "dsh-mw-focus-sidebar-toggle";
        button.innerHTML = FOCUS_SIDEBAR_ICON;
        button.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (phase === "hidden") applyTier("rail");
          else if (phase === "rail") applyTier("hidden");
        });
        document.body.appendChild(button);
        updateButton();
      };
      const syncFromFrame = () => {
        if (disposed || frame === null) return;
        const collapsed = frame.hasAttribute("data-sidebar-collapsed");
        if (!collapsed) {
          if (phase !== "external") applyTier("external");
        } else if (phase === "external" || phase === "waiting") {
          applyTier("hidden");
        }
      };
      const schedule = () => {
        if (disposed || timer !== undefined) return;
        timer = setTimeout(() => {
          timer = undefined;
          step();
        }, 100);
      };
      const step = () => {
        if (disposed) return;
        const overlay = document.querySelector("[data-shell-overlay]");
        const nextFrame = overlay instanceof Element ? overlay.parentElement : null;
        if (nextFrame !== null && nextFrame !== frame) {
          if (frameObserver !== null) frameObserver.disconnect();
          if (frame !== null) frame.removeAttribute("data-dsh-mw-focus-sidebar-frame");
          frame = nextFrame;
          frame.setAttribute("data-dsh-mw-focus-sidebar-frame", "");
          frameObserver = new MutationObserver(syncFromFrame);
          frameObserver.observe(frame, { attributes: true, attributeFilter: ["data-sidebar-collapsed"] });
          ensureButton();
        }
        if (frame !== null) {
          if (frame.hasAttribute("data-sidebar-collapsed")) {
            if (phase === "waiting" || phase === "external") applyTier("hidden");
            return;
          }
          if (phase === "waiting" && !toggleRequested) {
            const layout = ctx.get("layout");
            if (layout !== undefined && typeof layout.toggleSidebar === "function") {
              toggleRequested = true;
              try {
                layout.toggleSidebar();
              } catch (error) {
                toggleRequested = false;
                console.warn("multi-window: could not collapse the sidebar through layout", error);
              }
            }
          }
        }
        attempts += 1;
        if (attempts < 100) schedule();
      };
      step();
      return () => {
        disposed = true;
        stop();
        if (frameObserver !== null) frameObserver.disconnect();
        if (frame !== null) frame.removeAttribute("data-dsh-mw-focus-sidebar-frame");
        if (button !== null) button.remove();
        html.removeAttribute("data-dsh-mw-focus-sidebar-tier");
      };
    }
    /** Keep a panel-targeted focus window on its requested main panel. */
    function followPanel(ctx, panelId, t) {
      const layout = ctx.get("layout");
      console.info(`multi-window: selecting focused panel ${panelId}`);
      let done = false;
      let timer = 0;
      let stableSince = 0;
      let startedAt = Date.now();
      let warned = false;
      const finish = () => {
        if (done) return;
        done = true;
        if (timer !== 0) clearTimeout(timer);
        timer = 0;
      };
      const tick = () => {
        if (done) return;
        try {
          const active = layout.panelInfo.getSnapshot().activePanelId;
          if (active === panelId) {
            if (stableSince === 0) stableSince = Date.now();
            if (Date.now() - stableSince >= 10000) {
              console.info(`multi-window: focused panel ${panelId} selected`);
              finish();
              return;
            }
          } else {
            stableSince = 0;
            layout.selectPanel(panelId);
          }
        } catch (error) {
          if (!warned) {
            warned = true;
            console.warn(`multi-window: panel ${panelId} is not registered yet`, error);
          }
        }
        if (Date.now() - startedAt >= 45000) {
          console.warn(`multi-window: could not select focused panel ${panelId}`);
          publishFailure({ text: t("toast.focusFailed"), seq: ++failureSeq });
          finish();
          return;
        }
        timer = setTimeout(tick, 300);
      };
      timer = setTimeout(tick, 300);
      return finish;
    }
    /**
     * Plain-DOM launcher for the non-Session main panels.
     *
     * Global panels do not share a titlebar slot, and reading panel state from
     * the slot hook proved unreliable in the overlay seat; the same observable
     * (`ctx.layout.panelInfo`) plus the active sidebar row gives a direct,
     * framework-independent answer.
     */
    function installPanelFocusLauncher(ctx, t, openFocus) {
      const actions = document.createElement("div");
      actions.className = "dsh-mw-focus-actions dsh-mw-panel-focus-actions";
      actions.style.display = "none";
      const makeButton = (label, title, onClick) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "dsh-mw-focus-button";
        button.setAttribute("aria-label", title);
        button.title = title;
        button.textContent = label;
        button.addEventListener("click", onClick);
        return button;
      };
      let currentId = null;
      const onClickFocus = () => {
        if (currentId !== null) void openFocus({ kind: "panel", id: currentId, title: panelLabel(ctx, currentId) }, { full: true });
      };
      const focusButtonEl = makeButton(t("focus.button"), t("menu.openInWindow"), onClickFocus);
      actions.append(focusButtonEl);
      document.body.appendChild(actions);
      const activeFromDom = () => {
        const active = document.querySelector("nav button[aria-current='page'][aria-label]");
        if (active === null) return null;
        const label = (active.getAttribute("aria-label") || "").trim();
        const hit = slotChoices(ctx, "sidebar.panellist").find((row) => row.label === label);
        return hit !== undefined ? hit.id : null;
      };
      const sync = () => {
        let id = activeFromDom();
        if (id === null) {
          try {
            const fromStore = ctx.get("layout").panelInfo.getSnapshot().activePanelId;
            id = typeof fromStore === "string" ? fromStore : null;
          } catch {}
        }
        currentId = id;
        actions.style.display = id === null ? "none" : "inline-flex";
      };
      let unsub = null;
      try { unsub = ctx.get("layout").panelInfo.subscribe(sync); } catch {}
      const timer = setInterval(sync, 350);
      // A click on a sidebar row changes the panel in the next React commit;
      // re-check just after it lands, so the launcher never lags behind the page.
      const syncSoon = () => { setTimeout(sync, 0); requestAnimationFrame(sync); };
      const observer = new MutationObserver(syncSoon);
      observer.observe(document.body, { childList: true });
      window.addEventListener("click", syncSoon, true);
      window.addEventListener("pointerdown", syncSoon, true);
      window.addEventListener("hashchange", syncSoon);
      sync();
      return () => {
        clearInterval(timer);
        observer.disconnect();
        window.removeEventListener("click", syncSoon, true);
        window.removeEventListener("pointerdown", syncSoon, true);
        window.removeEventListener("hashchange", syncSoon);
        if (typeof unsub === "function") unsub();
        focusButtonEl.removeEventListener("click", onClickFocus);
        actions.remove();
      };
    }
    /** Small window glyph for the DOM-built sidebar-panel hover buttons. */
    const PANEL_FOCUS_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.8" width="12" height="10.4" rx="1.7"/><path d="M2.5 5.8h11"/><path d="M4.7 4.3h1.1"/></svg>';
    /**
     * Sidebar global-panel rows have no action slot, but pinned rows already
     * reveal an action button on hover (the unpin pin). Attach a second,
     * equally-placed hover button to those rows, driven by the same
     * `sidebar.panellist` label→id map as the context menu.
     */
    function installPanelHoverActions(ctx, t, openFocus) {
      const observedRows = new WeakSet();
      const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(() => scan()) : null;
      const textOf = (el) => (el?.innerText || el?.textContent || "").trim().replace(/\s+/gu, " ");
      const barOrOwnMenu = (item) => item.closest(".dsh-mw-l2-menu") !== null;
      const fillMoreAction = (action, hit) => {
        const title = `${t("menu.openInFocus")} · ${hit.label}`;
        action.title = title;
        action.setAttribute("aria-label", title);
        action.setAttribute("data-dsh-mw-panel-id", hit.id);
        action.setAttribute("data-dsh-mw-panel-label", hit.label);
      };
      const scan = () => {
        const rows = slotChoices(ctx, "sidebar.panellist");
        const byLabel = new Map(rows.map((row) => [row.label, row]));
        for (const rowButton of document.querySelectorAll("nav button[aria-label]")) {
          if (rowButton.hasAttribute("aria-haspopup")) continue;
          const label = (rowButton.getAttribute("aria-label") || "").trim();
          const hit = byLabel.get(label);
          if (hit === undefined) continue;
          const entry = rowButton.parentElement;
          if (entry === null) continue;
          let action = null;
          for (const child of entry.children) {
            if (child.classList.contains("dsh-mw-panel-focus-action")) { action = child; break; }
          }
          if (action === null) {
            action = document.createElement("button");
            action.type = "button";
            action.className = "dsh-mw-panel-focus-action";
            action.innerHTML = PANEL_FOCUS_ICON;
            action.addEventListener("click", (event) => {
              event.stopPropagation();
              const id = action.getAttribute("data-dsh-mw-panel-id");
              if (id === null || id === "") return;
              const title = action.getAttribute("data-dsh-mw-panel-label") || panelLabel(ctx, id);
              void openFocus({ kind: "panel", id, title });
            });
            entry.appendChild(action);
          }
          const title = t("menu.openInFocus");
          action.title = title;
          action.setAttribute("aria-label", title);
          action.setAttribute("data-dsh-mw-panel-id", hit.id);
          action.setAttribute("data-dsh-mw-panel-label", hit.label);
          let hasUnpin = false;
          for (const child of entry.children) {
            if (child !== action && child !== rowButton && child.tagName === "BUTTON") hasUnpin = true;
          }
          entry.setAttribute("data-dsh-mw-panel-entry", hasUnpin ? "with-unpin" : "solo");
          rowButton.setAttribute("data-dsh-mw-panel-row", "");
          const rail = rowButton.getBoundingClientRect().width <= 48 || entry.getBoundingClientRect().width <= 48;
          entry.toggleAttribute("data-dsh-mw-panel-rail", rail);
          if (resizeObserver !== null && !observedRows.has(rowButton)) {
            observedRows.add(rowButton);
            resizeObserver.observe(rowButton);
          }
        }
        // The sidebar More menu lists unpinned panels in a portal. Its rows
        // have the native pin quick action but no focus slot, so attach the
        // same hover window action beside the pin.
        for (const item of document.querySelectorAll('[role="menu"] button[role="menuitem"]')) {
          if (barOrOwnMenu(item)) continue;
          if (item.hasAttribute("aria-label")) continue;
          const text = textOf(item);
          const hit = byLabel.get(text);
          if (hit === undefined) continue;
          let row = item.parentElement;
          let depth = 0;
          while (row !== null && depth < 4 && row.getAttribute("role") !== "menu"
            && row.querySelector('button[role="menuitem"][aria-label]') === null) {
            row = row.parentElement;
            depth += 1;
          }
          if (row === null || row.getAttribute("role") === "menu") {
            row = item.parentElement?.parentElement ?? item.parentElement;
          }
          if (row === null) continue;
          let action = null;
          for (const child of row.children) {
            if (child.classList.contains("dsh-mw-more-focus-action")) { action = child; break; }
          }
          if (action === null) {
            action = document.createElement("button");
            action.type = "button";
            action.className = "dsh-mw-more-focus-action";
            action.setAttribute("role", "menuitem");
            action.innerHTML = PANEL_FOCUS_ICON;
            action.addEventListener("click", (event) => {
              event.preventDefault();
              event.stopPropagation();
              const id = action.getAttribute("data-dsh-mw-panel-id");
              if (id === null || id === "") return;
              const title = action.getAttribute("data-dsh-mw-panel-label") || panelLabel(ctx, id);
              const trigger = Array.from(document.querySelectorAll('button[aria-haspopup="menu"][aria-expanded="true"]'))
                .find((button) => !button.closest('[role="menu"]'));
              try { trigger?.click(); } catch {}
              void openFocus({ kind: "panel", id, title });
            });
            row.appendChild(action);
          }
          fillMoreAction(action, hit);
          row.setAttribute("data-dsh-mw-more-row", "");
        }
      };
      const observer = new MutationObserver(scan);
      observer.observe(document.body, { childList: true, subtree: true });
      const timer = setInterval(scan, 400);
      scan();
      return () => {
        clearInterval(timer);
        if (resizeObserver !== null) resizeObserver.disconnect();
        observer.disconnect();
        for (const el of document.querySelectorAll(".dsh-mw-panel-focus-action")) el.remove();
        for (const el of document.querySelectorAll(".dsh-mw-more-focus-action")) el.remove();
        for (const el of document.querySelectorAll("[data-dsh-mw-more-row]")) el.removeAttribute("data-dsh-mw-more-row");
        for (const el of document.querySelectorAll("[data-dsh-mw-panel-entry]")) {
          el.removeAttribute("data-dsh-mw-panel-entry");
          el.removeAttribute("data-dsh-mw-panel-rail");
        }
        for (const el of document.querySelectorAll("[data-dsh-mw-panel-row]")) el.removeAttribute("data-dsh-mw-panel-row");
      };
    }
    function focusButton(t, onClick, options = {}) {
      const label = options.label ?? t("focus.button");
      return react_jsx_runtime.jsxs("button", {
        type: "button",
        className: `dsh-mw-focus-button${options.className === undefined ? "" : " " + options.className}`,
        title: options.title ?? label,
        "aria-label": options.title ?? label,
        onClick,
        children: [
          react_jsx_runtime.jsx(primitives.IconRightUpOutlineRegular, { size: 14, "aria-hidden": true }, "icon"),
          react_jsx_runtime.jsx("span", { children: label }, "label")
        ]
      });
    }
    function HeaderFocusButton(props) {
      const { t, sessionId, openFocus, isFocusWindow } = props;
      if (isFocusWindow || typeof sessionId !== "string" || sessionId === "") return null;
      return focusButton(t, () => { void openFocus({ kind: "session", id: sessionId }, { full: true }); }, {
        label: t("focus.button"),
        title: t("menu.openInWindow")
      });
    }
    /**
     * Session-row hover quick action: rides the row's own
     * `sidebar.workspaces.session.row.action` list (after "..."、archive、pin),
     * so it appears and disappears with the row's other hover controls.
     */
    function SessionRowFocusAction(props) {
      const { t, sessionId, displayTitle, openFocus } = props;
      if (typeof sessionId !== "string" || sessionId === "") return null;
      return react_jsx_runtime.jsx(primitives.Tooltip, {
        label: t("menu.openInFocus"),
        side: "bottom",
        align: "end",
        delayMs: 500,
        portal: true,
        children: react_jsx_runtime.jsx("button", {
          type: "button",
          className: "dsh-mw-session-focus-action",
          "aria-label": t("menu.openInFocus"),
          onClick: (event) => {
            event.stopPropagation();
            void openFocus({ kind: "session", id: sessionId, title: typeof displayTitle === "string" ? displayTitle : undefined });
          },
          children: react_jsx_runtime.jsx(primitives.IconWindowOutlineRegular, { size: 14, "aria-hidden": true })
        })
      });
    }
    function FocusSettingsView(props) {
      const { t, anchor, renderFactorySlot } = props;
      const close = () => { try { window.close(); } catch {} };
      const title = anchor.title !== "" ? anchor.title : t("focus.button");
      return react_jsx_runtime.jsxs("div", {
        className: "dsh-mw-focus-settings",
        role: "dialog",
        "aria-modal": "true",
        "aria-label": title,
        children: [
          react_jsx_runtime.jsxs("div", {
            className: "dsh-mw-focus-settings-bar",
            children: [
              react_jsx_runtime.jsx("span", { className: "dsh-mw-focus-settings-title", children: title }, "title"),
              react_jsx_runtime.jsx("button", { type: "button", className: "dsh-mw-focus-settings-close", onClick: close, children: t("focus.close") }, "close")
            ]
          }, "bar"),
          react_jsx_runtime.jsx("div", {
            className: "dsh-mw-focus-settings-body",
            children: renderFactorySlot("settings.section.view", { id: anchor.settings, close })
          }, "body")
        ]
      });
    }
    /**
     * General Settings > Interaction & shortcuts row.
     *
     * Uses the same layout and switch geometry as the host's own rows. The
     * value lives in the Host-owned multi-window state, so it is shared by the
     * main window and every sidecar and survives restarts.
     */
    function RememberWorkspaceSetting(props) {
      const { t } = props;
      const [value, setValue] = react.useState(null);
      const [busy, setBusy] = react.useState(false);
      const [failed, setFailed] = react.useState(false);
      react.useEffect(() => {
        let alive = true;
        fetch(SETTINGS_ROUTE, { method: "GET", credentials: "same-origin" })
          .then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.json();
          })
          .then((body) => {
            if (alive && body?.ok === true && body.settings !== null && typeof body.settings === "object") {
              setValue(body.settings.rememberWorkspace === true);
            }
          })
          .catch(() => {});
        return () => { alive = false; };
      }, []);
      const change = () => {
        if (busy || value === null) return;
        const next = !value;
        setFailed(false);
        setBusy(true);
        fetch(SETTINGS_ROUTE, {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rememberWorkspace: next }),
        })
          .then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.json();
          })
          .then((body) => {
            if (body?.ok !== true || body.settings === null || typeof body.settings !== "object") throw new Error("invalid response");
            setValue(body.settings.rememberWorkspace === true);
          })
          .catch(() => { setFailed(true); })
          .finally(() => { setBusy(false); });
      };
      const title = t("setting.remember.title");
      const description = t("setting.remember.desc");
      return react_jsx_runtime.jsxs("div", {
        className: "dsh-mw-setting-row",
        children: [
          react_jsx_runtime.jsxs("div", {
            children: [
              react_jsx_runtime.jsx("div", { className: "dsh-mw-setting-title", children: title }, "title"),
              react_jsx_runtime.jsx("div", { className: "dsh-mw-setting-desc", children: description }, "desc"),
              failed && react_jsx_runtime.jsx("div", {
                className: "dsh-mw-setting-error",
                role: "alert",
                children: t("setting.remember.error"),
              }, "error")
            ]
          }, "text"),
          react_jsx_runtime.jsx("button", {
            type: "button",
            role: "switch",
            className: "dsh-mw-switch",
            "aria-checked": value === true,
            "aria-label": title,
            disabled: busy || value === null,
            onClick: change,
            children: react_jsx_runtime.jsx("span", { className: "dsh-mw-switch-thumb" }),
          }, "switch")
        ]
      });
    }
    function installFocusMenus(ctx, t, openFocus, openEnv) {
      const sessionTitle = (sessionId, known) => {
        if (typeof known === "string" && known !== "") return known;
        const row = ctx.get("sessions").list.getSnapshot().byId[sessionId];
        return typeof row?.displayTitle === "string" ? row.displayTitle : "";
      };
      const openSession = (sessionId, knownTitle) => {
        void openFocus({ kind: "session", id: sessionId, title: sessionTitle(sessionId, knownTitle) });
      };
      // Built-in context-menu registrations: session rows/breadcrumbs and the
      // header ellipsis use the framework's own right-click path.
      ctx.effect(() => ctx.contextMenus.register({
        id: "multi-window.focus.session",
        target: "session",
        order: 550,
        resolve: (value) => [{
          id: "open-focus-window",
          label: t("menu.openInFocus"),
          run: () => { openSession(value.sessionId, value.displayTitle); }
        }]
      }), "multi-window: session focus menu");
      ctx.effect(() => ctx.contextMenus.register({
        id: "multi-window.focus.session-header",
        target: "sessionHeader",
        order: 550,
        resolve: (value) => {
          if (typeof value?.sessionId !== "string" || value.sessionId === "") return [];
          return [{
            id: "open-focus-window",
            label: t("menu.openInFocus"),
            run: () => { openSession(value.sessionId); }
          }];
        }
      }), "multi-window: session header focus menu");
      ctx.effect(() => ctx.contextMenus.register({
        id: "multi-window.focus.nav",
        target: "multiWindowNav",
        order: 100,
        resolve: (value) => {
          if (value === null || typeof value !== "object" || typeof value.kind !== "string" || typeof value.id !== "string") return [];
          return [{
            id: "open-focus-window",
            label: t("menu.openInFocus"),
            run: () => { void openFocus(value); }
          }];
        }
      }), "multi-window: navigation focus menu");
      ctx.effect(() => ctx.contextMenus.register({
        id: "multi-window.env",
        target: "multiWindowEnv",
        order: 100,
        resolve: (value) => {
          if (value === null || typeof value !== "object" || typeof value.sessionId !== "string" || value.sessionId === "") return [];
          return [{
            id: "open-environment-window",
            label: t("menu.openEnv"),
            run: () => { void openEnv(value.sessionId, value.displayTitle); }
          }];
        }
      }), "multi-window: environment window menu");

      // Sidebar panel rows, the More menu and Settings navigation do not have a
      // context-menu trigger of their own. Identify them by their stable roles
      // and labels, then open the same built-in menu surface for our target.
      const onContextMenu = (event) => {
        if (event.defaultPrevented || !(event.target instanceof Element)) return;
        const element = event.target;
        const panels = slotChoices(ctx, "sidebar.panellist");
        const panelByLabel = new Map(panels.map((row) => [row.label, row]));
        const settingsRows = slotChoices(ctx, "settings.section");
        const settingsByLabel = new Map(settingsRows.map((row) => [row.label, row]));
        let target;
        const dialog = element.closest('[data-shortcut-modal="settings"]');
        if (dialog !== null) {
          const button = element.closest("nav button");
          if (button !== null && dialog.contains(button)) {
            const text = (button.innerText || button.getAttribute("aria-label") || "").trim().replace(/\s+/gu, " ");
            const hit = settingsByLabel.get(text) ?? settingsRows.find((row) => text === row.label || text.startsWith(row.label));
            if (hit !== undefined) target = { kind: "settings", id: hit.id, title: hit.label };
          }
        } else {
          const menuItem = element.closest('[role="menu"] [role="menuitem"]');
          if (menuItem !== null) {
            // Text is the reliable discriminator: pin/unpin rows are icon
            // buttons with no label text, while panel rows show their label.
            const text = (menuItem.innerText || "").trim().replace(/\s+/gu, " ");
            const hit = panelByLabel.get(text);
            if (hit !== undefined) target = { kind: "panel", id: hit.id, title: hit.label };
            else if (/^(设置|Settings)(…|\.\.\.)?$/iu.test(text)) target = { kind: "settings", id: "general", title: text };
          } else {
            const button = element.closest("nav button[aria-label]");
            if (button !== null && !button.hasAttribute("aria-haspopup")) {
              const hit = panelByLabel.get(button.getAttribute("aria-label") || "");
              if (hit !== undefined) target = { kind: "panel", id: hit.id, title: hit.label };
            }
          }
        }
        if (target === undefined) return;
        event.preventDefault();
        event.stopPropagation();
        let x = event.clientX;
        let y = event.clientY;
        if (x === 0 && y === 0) {
          const rect = element.getBoundingClientRect();
          x = rect.left + 8;
          y = rect.bottom;
        }
        ctx.contextMenus.open({ kind: "multiWindowNav", value: target }, { x, y });
      };
      ctx.effect(() => {
        document.addEventListener("contextmenu", onContextMenu, true);
        return () => document.removeEventListener("contextmenu", onContextMenu, true);
      }, "multi-window: navigation context menu");

      // The Session panel ("环境") is a Chat-local aside, not a routed page.
      // Let its own row menus run first (React's bubble handlers call
      // preventDefault); only a right-click that no native handler claimed
      // opens a focus-menu entry to detach the whole panel.
      const onEnvContextMenu = (event) => {
        if (event.defaultPrevented || !(event.target instanceof Element)) return;
        const panel = event.target.closest("[data-session-panel]");
        if (panel === null) return;
        const host = panel.closest("[data-conversation-session]");
        let sessionId = host?.getAttribute("data-conversation-session") ?? "";
        if (sessionId === "" && panel.id.startsWith("dsh-session-panel-")) sessionId = panel.id.slice("dsh-session-panel-".length);
        if (sessionId === "") return;
        event.preventDefault();
        event.stopPropagation();
        ctx.contextMenus.open(
          { kind: "multiWindowEnv", value: { sessionId, displayTitle: sessionTitle(sessionId, "") } },
          { x: event.clientX, y: event.clientY },
        );
      };
      ctx.effect(() => {
        window.addEventListener("contextmenu", onEnvContextMenu, false);
        return () => window.removeEventListener("contextmenu", onEnvContextMenu, false);
      }, "multi-window: environment panel context menu");
    }
    /**
     * Detached Environment window shell.
     *
     * The Session panel is a Chat-local aside, not a routed page, and it only
     * renders while its dock probe reports that there is room. In this window
     * we keep the probe at one pixel through CSS, then hide every sibling
     * around the panel's ancestor chain inside the app root. The panel itself
     * is lifted to a fixed, window-filling surface by the env CSS. Overlays
     * (menus, tooltips, dialogs) live outside the centre column and stay live.
     */
    function installEnvWindow(anchor) {
      const html = document.documentElement;
      const targetId = anchor.session !== "" ? "dsh-session-panel-" + anchor.session : "";
      const marks = new Set();
      let lastOpenTry = 0;
      html.setAttribute("data-dsh-multi-window-env", "");
      const isolate = () => {
        const panel = targetId !== "" ? document.getElementById(targetId) : null;
        if (panel === null) {
          // If this dedicated profile ever stored pinned=false, reopen through
          // the panel's own toggle. Only act while the target Session is shown.
          const convo = document.querySelector("[data-conversation-session]");
          const toggle = document.querySelector("[data-session-panel-toggle]");
          const onTarget = convo !== null && convo.getAttribute("data-conversation-session") === anchor.session;
          if (onTarget && toggle !== null && toggle.getAttribute("aria-expanded") !== "true"
            && !toggle.hasAttribute("aria-disabled") && Date.now() - lastOpenTry > 1500) {
            lastOpenTry = Date.now();
            try { toggle.click(); } catch {}
          }
          return;
        }
        html.setAttribute("data-dsh-multi-window-env", "");
        let node = panel;
        while (node !== null && node.parentElement !== null && node.parentElement !== document.body) {
          const parent = node.parentElement;
          for (const child of Array.from(parent.children)) {
            if (child === node) continue;
            if (child.matches("[data-shell-overlay], [data-session-panel-probe]")) continue;
            const tag = child.tagName;
            if (tag === "SCRIPT" || tag === "STYLE" || tag === "LINK") continue;
            if (!child.hasAttribute("data-dsh-mw-env-hidden")) {
              child.setAttribute("data-dsh-mw-env-hidden", "");
              marks.add(child);
            }
          }
          node = parent;
        }
      };
      let scheduled = false;
      const schedule = () => {
        if (scheduled) return;
        scheduled = true;
        setTimeout(() => {
          scheduled = false;
          try { isolate(); } catch (error) { console.error("multi-window: env isolate failed", error); }
        }, 30);
      };
      const observer = new MutationObserver(schedule);
      observer.observe(document.body, { childList: true, subtree: true });
      const timer = setInterval(isolate, 500);
      isolate();
      return () => {
        clearInterval(timer);
        observer.disconnect();
        for (const el of marks) el.removeAttribute("data-dsh-mw-env-hidden");
        marks.clear();
        html.removeAttribute("data-dsh-multi-window-env");
      };
    }
    /**
     * L2 conversation focus window: keep the title, conversation and composer,
     * fold header controls and views into one "⋯" popover, hide footer stats
     * and move the Session panel ("环境") into its own top-level window.
     *
     * All original controls stay mounted and operate through their native DOM
     * buttons, so mode switching, undo/redo, snapshots, tabs and shortcuts keep
     * working. Only this focus window's own profile is touched: closing the
     * native session panel uses its toggle, never the shared main-window state.
     */
    function installConversationL2(ctx, t, anchor, openFocus, openEnv) {
      const html = document.documentElement;
      const sessionId = anchor.session;
      const baseTitle = typeof anchor.title === "string" ? anchor.title : "";
      const marks = new Set();
      let bar = null;
      let menuEl = null;
      let menuOpen = false;
      let moreBtn = null;
      let envBtn = null;
      let headerRef = null;
      let lastToggle = 0;
      let closedPanel = false;
      let scheduled = false;
      const mark = (el) => {
        if (el === null || el === undefined) return;
        if (!el.hasAttribute("data-dsh-mw-l2-hidden")) {
          el.setAttribute("data-dsh-mw-l2-hidden", "");
          marks.add(el);
        }
      };
      const txt = (el) => (el?.innerText || el?.textContent || "").trim().replace(/\s+/gu, " ");
      const targetConversation = () => {
        for (const el of document.querySelectorAll("[data-conversation-session]")) {
          if (el.getAttribute("data-conversation-session") === sessionId) return el;
        }
        return null;
      };
      const getHeader = () => {
        const headers = Array.from(document.querySelectorAll("header[data-window-drag]"));
        return headers.find((h) => h.querySelector("button") !== null) ?? null;
      };
      const tabsOf = (header) => {
        if (header === null) return [];
        const labels = [t("l2.view.chat"), t("l2.view.trace"), t("l2.view.stats")];
        const all = Array.from(header.querySelectorAll("button"));
        return labels.map((label) => all.find((b) =>
          (bar === null || !bar.contains(b)) && txt(b) === label));
      };
      const closePanel = () => {
        const toggle = document.querySelector("[data-session-panel-toggle]");
        if (toggle === null || Date.now() - lastToggle < 1500) return;
        if (toggle.getAttribute("aria-expanded") === "true") {
          lastToggle = Date.now();
          closedPanel = true;
          try { toggle.click(); } catch {}
        }
      };
      const closeMenu = () => {
        menuOpen = false;
        if (menuEl !== null) menuEl.hidden = true;
        if (moreBtn !== null) moreBtn.setAttribute("aria-expanded", "false");
      };
      const clickNative = (el) => {
        if (el === null || el === undefined || el.disabled === true) return;
        try { el.click(); } catch {}
      };
      const buildMenu = () => {
        if (menuEl === null) return;
        menuEl.replaceChildren();
        const header = getHeader();
        const tabs = tabsOf(header);
        const addSection = (label) => {
          const d = document.createElement("div");
          d.className = "dsh-mw-l2-section";
          d.textContent = label;
          menuEl.appendChild(d);
        };
        const addSep = () => {
          const d = document.createElement("div");
          d.className = "dsh-mw-l2-sep";
          menuEl.appendChild(d);
        };
        const addItem = (label, action, opts = {}) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "dsh-mw-l2-item";
          b.setAttribute("role", "menuitem");
          if (opts.disabled === true) b.disabled = true;
          if (opts.active === true) b.setAttribute("data-active", "");
          const s = document.createElement("span");
          s.textContent = label;
          b.appendChild(s);
          if (opts.active === true) {
            const c = document.createElement("span");
            c.className = "dsh-mw-l2-check";
            c.textContent = "✓";
            b.appendChild(c);
          }
          b.addEventListener("click", (event) => {
            event.stopPropagation();
            closeMenu();
            try { action(); } catch (error) { console.error("multi-window: L2 action failed", error); }
          });
          menuEl.appendChild(b);
        };
        addSection(t("l2.section.view"));
        const viewLabels = [t("l2.view.chat"), t("l2.view.trace"), t("l2.view.stats")];
        for (let i = 0; i < viewLabels.length; i += 1) {
          const native = tabs[i];
          const active = native !== undefined && (native.getAttribute("aria-selected") === "true" || /tabActive/.test(String(native.className)));
          addItem(viewLabels[i], () => { clickNative(native); }, { disabled: native === undefined, active });
        }
        addSep();
        addSection(t("l2.section.tools"));
        const actions = header?.querySelector('[data-slot="conversation.session.header.actions"]');
        const undoGroup = actions?.querySelector("[data-undo-header]");
        const undoBtns = undoGroup !== null && undoGroup !== undefined ? Array.from(undoGroup.querySelectorAll("button")) : [];
        const undo = undoBtns[0];
        const redo = undoBtns[1];
        const snapshot = undoBtns[2];
        const snapshots = undoBtns[3];
        const modeEl = actions === null || actions === undefined ? null
          : (Array.from(actions.querySelectorAll("span[title]")).find((s) => s.closest("button") === null) ?? null);
        if (undo !== undefined) addItem(t("l2.undo"), () => { clickNative(undo); }, { disabled: undo.disabled === true });
        if (redo !== undefined) addItem(t("l2.redo"), () => { clickNative(redo); }, { disabled: redo.disabled === true });
        if (snapshot !== undefined) addItem(t("l2.snapshot"), () => { clickNative(snapshot); }, { disabled: snapshot.disabled === true });
        if (snapshots !== undefined) addItem(t("l2.snapshots"), () => { clickNative(snapshots); }, { disabled: snapshots.disabled === true });
        if (modeEl !== null) {
          addItem(txt(modeEl) !== "" ? `${t("l2.mode")} · ${txt(modeEl)}` : t("l2.mode"), () => { clickNative(modeEl); });
        }
        addSep();
        addSection(t("l2.section.window"));
        addItem(t("l2.openEnv"), () => { void openEnv(sessionId, baseTitle); });
        addItem(t("l2.openFull"), () => { void openFocus({ kind: "session", id: sessionId, title: baseTitle }, { full: true }); });
        const nativeMenuTrigger = header?.querySelector('[data-context-menu-trigger]');
        if (nativeMenuTrigger !== undefined && nativeMenuTrigger !== null) {
          addItem(t("l2.sessionMenu"), () => {
            const r = moreBtn !== null ? moreBtn.getBoundingClientRect() : { left: 12, bottom: 40 };
            ctx.contextMenus.open({ kind: "session", value: { sessionId, displayTitle: baseTitle } }, { x: r.left, y: r.bottom });
          });
        }
      };
      const openMenu = () => {
        if (menuEl === null) return;
        menuOpen = true;
        buildMenu();
        menuEl.hidden = false;
        if (moreBtn !== null) moreBtn.setAttribute("aria-expanded", "true");
      };
      const ensureBar = (header) => {
        if (bar !== null && bar.parentElement === header) return;
        if (bar !== null) bar.remove();
        closeMenu();
        bar = document.createElement("div");
        bar.className = "dsh-mw-l2-bar";
        bar.setAttribute("data-dsh-mw-l2-bar", "");
        envBtn = document.createElement("button");
        envBtn.type = "button";
        envBtn.className = "dsh-mw-l2-button dsh-mw-l2-env";
        envBtn.title = t("l2.openEnv");
        envBtn.setAttribute("aria-label", t("l2.openEnv"));
        const dot = document.createElement("span");
        dot.className = "dsh-mw-l2-env-dot";
        dot.setAttribute("aria-hidden", "true");
        const envLabel = document.createElement("span");
        envLabel.textContent = t("env.action");
        envBtn.append(dot, envLabel);
        envBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          closeMenu();
          void openEnv(sessionId, baseTitle);
        });
        moreBtn = document.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "dsh-mw-l2-button dsh-mw-l2-more";
        moreBtn.title = t("l2.more");
        moreBtn.setAttribute("aria-label", t("l2.more"));
        moreBtn.setAttribute("aria-haspopup", "menu");
        moreBtn.setAttribute("aria-expanded", "false");
        moreBtn.textContent = "⋯";
        moreBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          if (menuOpen) closeMenu(); else openMenu();
        });
        menuEl = document.createElement("div");
        menuEl.className = "dsh-mw-l2-menu";
        menuEl.setAttribute("role", "menu");
        menuEl.hidden = true;
        bar.append(envBtn, moreBtn, menuEl);
        header.appendChild(bar);
      };
      const applyChrome = (header) => {
        if (!header.hasAttribute("data-dsh-mw-l2-header")) {
          header.setAttribute("data-dsh-mw-l2-header", "");
          marks.add(header);
        }
        const tabs = tabsOf(header).filter((b) => b !== undefined);
        if (tabs.length === 3) {
          let parent = tabs[0].parentElement;
          while (parent !== null && parent !== header && !tabs.every((b) => parent.contains(b))) parent = parent.parentElement;
          if (parent !== null && parent !== header) mark(parent);
          else for (const b of tabs) mark(b);
          const viewsMore = Array.from(header.querySelectorAll("button")).find((b) =>
            (bar === null || !bar.contains(b)) && /viewsMore/.test(String(b.className)));
          if (viewsMore !== undefined) mark(viewsMore);
        }
        for (const el of header.querySelectorAll("[data-context-menu-trigger], [data-sidebar-right-expand]")) {
          if (bar === null || !bar.contains(el)) mark(el);
        }
        for (const el of document.querySelectorAll("[data-composer-dock], [data-composer-stat]")) mark(el);
        for (const el of document.querySelectorAll('button[aria-label*="NodeJS"], button[aria-label*="Host CPU"]')) mark(el);
        const toggle = header.querySelector("[data-session-panel-toggle]");
        if (envBtn !== null) {
          if (toggle !== null && toggle.hasAttribute("data-running")) envBtn.setAttribute("data-running", "");
          else envBtn.removeAttribute("data-running");
        }
      };
      const apply = () => {
        if (targetConversation() === null) return;
        const header = getHeader();
        if (header === null) return;
        closePanel();
        if (header !== headerRef) {
          headerRef = header;
          ensureBar(header);
        } else if (bar === null || bar.parentElement !== header) {
          ensureBar(header);
        }
        applyChrome(header);
      };
      const schedule = () => {
        if (scheduled) return;
        scheduled = true;
        setTimeout(() => {
          scheduled = false;
          try { apply(); } catch (error) { console.error("multi-window: conversation L2 failed", error); }
        }, 40);
      };
      const onPointerDown = (event) => {
        if (!menuOpen || bar === null) return;
        if (event.target instanceof Node && bar.contains(event.target)) return;
        closeMenu();
      };
      const onKeyDown = (event) => {
        if (event.key === "Escape" && menuOpen) closeMenu();
      };
      html.setAttribute("data-dsh-multi-window-conversation-l2", "");
      document.addEventListener("pointerdown", onPointerDown, true);
      window.addEventListener("keydown", onKeyDown, true);
      const observer = new MutationObserver(schedule);
      observer.observe(document.body, { childList: true, subtree: true });
      const timer = setInterval(apply, 500);
      apply();
      return () => {
        clearInterval(timer);
        observer.disconnect();
        document.removeEventListener("pointerdown", onPointerDown, true);
        window.removeEventListener("keydown", onKeyDown, true);
        if (bar !== null) bar.remove();
        for (const el of marks) {
          el.removeAttribute("data-dsh-mw-l2-hidden");
          el.removeAttribute("data-dsh-mw-l2-header");
        }
        marks.clear();
        html.removeAttribute("data-dsh-multi-window-conversation-l2");
        if (closedPanel) {
          const toggle = document.querySelector("[data-session-panel-toggle]");
          if (toggle !== null && toggle.getAttribute("aria-expanded") === "false") {
            try { toggle.click(); } catch {}
          }
        }
      };
    }
    /**
     * Keep a small, curated set of front-end preferences shared across windows.
     *
     * The sidecars are separate Chromium profiles and the Desktop main window
     * uses a different origin (`dsh-app://app`), so localStorage is isolated by
     * platform design rather than by a user-facing setting. Host routes mirror
     * the shared preference keys; window-local layout, session drafts, dock
     * pins, and similar transient UI state are deliberately excluded.
     */
    function installSharedPreferences(anchor) {
      if (typeof window === "undefined" || typeof Storage === "undefined") return () => {};
      let rawStorage;
      try { rawStorage = window.localStorage; } catch { return () => {}; }
      if (!rawStorage) return () => {};
      const proto = Storage.prototype;
      const nativeGet = proto.getItem;
      const nativeSet = proto.setItem;
      const nativeRemove = proto.removeItem;
      const nativeClear = proto.clear;
      const nativeKey = proto.key;

      const API_VERSION = 1;
      const READY_EVENT = "dsh-multi-window:ready";
      const CHANGE_EVENT = "dsh-multi-window:preference";
      const MAX_VALUE_LENGTH = 2_000_000;
      const MAX_KEY_LENGTH = 512;
      const MAX_EARLY_WRITES = 4096;
      const MAX_CONFLICTS = 50;
      const POLL_INTERVAL_MS = 1500;

      const pendingSet = new Map();
      const pendingRemove = new Set();
      /** Keys the Host last reported as present, with the Host's value. */
      const hostValues = new Map();
      const hostTombstones = new Set();
      const earlyWrites = new Map();
      const listeners = new Set();
      const conflictLog = [];
      /**
       * Last Host value each pending local key was based on. Sent as `base` with
       * the write so the Host can tell us what we are about to overwrite when
       * another window changed the same key in between.
       */
      const pendingBase = new Map();
      const applyFailed = new Set();
      const refused = new Set();
      let knownKeys = new Set();
      let rules = null;
      let rulesSignature = "";
      let revision = 0;
      let hydrated = false;
      let disposed = false;
      let suppress = false;
      let flushing = false;
      let polling = false;
      let retryAfter = 0;
      let flushTimer;
      let retryTimer;
      let pollTimer;
      let seedTimer;
      let lastSyncAt = 0;
      let lastPollAt = 0;
      let lastError = null;
      let lastErrorAt = 0;
      let conflictCount = 0;

      // ---- raw storage access (never triggers the patched methods) ----
      const rawGet = (key) => {
        try { return nativeGet.call(rawStorage, key); } catch { return null; }
      };
      const rawSet = (key, value) => {
        try { nativeSet.call(rawStorage, key, value); return true; } catch { return false; }
      };
      const rawRemove = (key) => {
        try { nativeRemove.call(rawStorage, key); return true; } catch { return false; }
      };
      const rawKeys = () => {
        const keys = [];
        let count = 0;
        try { count = rawStorage.length; } catch { return keys; }
        for (let index = 0; index < count; index += 1) {
          try {
            const key = nativeKey.call(rawStorage, index);
            if (typeof key === "string") keys.push(key);
          } catch {}
        }
        return keys;
      };
      const applyLocal = (key, value) => {
        suppress = true;
        try {
          return value === null ? rawRemove(key) : rawSet(key, value);
        } finally {
          suppress = false;
        }
      };

      // ---- key rules shipped by the Host ----
      const compileRules = (raw) => {
        if (raw === null || typeof raw !== "object") return null;
        const regexes = [];
        if (Array.isArray(raw.builtin)) {
          for (const source of raw.builtin) {
            if (typeof source !== "string" || source.length === 0 || source.length > 300) continue;
            try { regexes.push(new RegExp(source, "u")); } catch {}
          }
        }
        const keys = new Set();
        if (Array.isArray(raw.keys)) {
          for (const key of raw.keys) {
            if (typeof key === "string" && key.length > 0 && key.length <= MAX_KEY_LENGTH && keys.size < 4096) keys.add(key);
          }
        }
        const prefixes = [];
        if (Array.isArray(raw.prefixes)) {
          for (const prefix of raw.prefixes) {
            if (typeof prefix === "string" && prefix.length >= 4 && prefix.length <= 256 && prefixes.length < 1024 && !prefixes.includes(prefix)) {
              prefixes.push(prefix);
            }
          }
        }
        const registrations = [];
        if (Array.isArray(raw.registrations)) {
          for (const entry of raw.registrations) {
            if (entry === null || typeof entry !== "object" || registrations.length >= 200) continue;
            registrations.push({
              id: typeof entry.id === "string" ? entry.id : "",
              keys: Array.isArray(entry.keys) ? entry.keys.filter((key) => typeof key === "string") : [],
              prefixes: Array.isArray(entry.prefixes) ? entry.prefixes.filter((prefix) => typeof prefix === "string") : [],
            });
          }
        }
        return {
          regexes,
          keys,
          prefixes,
          registrations,
          signature: JSON.stringify([
            regexes.map((pattern) => pattern.source),
            [...keys],
            prefixes,
            registrations.map((entry) => [entry.id, entry.keys, entry.prefixes]),
          ]),
        };
      };
      const isAllowed = (key) => {
        if (rules === null || typeof key !== "string" || key.length === 0 || key.length > MAX_KEY_LENGTH) return false;
        if (rules.keys.has(key)) return true;
        if (rules.prefixes.some((prefix) => key.startsWith(prefix))) return true;
        return rules.regexes.some((pattern) => pattern.test(key));
      };

      // ---- events ----
      const emit = (event) => {
        for (const listener of [...listeners]) {
          try { listener(event); } catch (error) { console.error("multi-window: preference listener failed", error); }
        }
        try { window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: event })); } catch {}
      };
      const reportConflict = (key, local, remote, pendingKind) => {
        conflictCount += 1;
        const event = {
          type: "conflict",
          key,
          local,
          remote,
          pending: pendingKind,
          resolution: "local-overwrote",
          at: Date.now(),
        };
        conflictLog.push(event);
        if (conflictLog.length > MAX_CONFLICTS) conflictLog.shift();
        emit(event);
      };

      // ---- local write queue ----
      const queueLocal = (key, value) => {
        if (!pendingBase.has(key)) pendingBase.set(key, hostValues.has(key) ? hostValues.get(key) : null);
        if (value === null) {
          pendingSet.delete(key);
          pendingRemove.add(key);
        } else {
          pendingRemove.delete(key);
          pendingSet.set(key, value);
        }
        if (hydrated) scheduleFlush(30);
      };
      const rememberEarly = (key, value) => {
        if (value !== null && value.length > MAX_VALUE_LENGTH) return;
        if (!earlyWrites.has(key) && earlyWrites.size >= MAX_EARLY_WRITES) return;
        earlyWrites.delete(key);
        earlyWrites.set(key, value);
      };

      /**
       * Install the rules carried by a snapshot. Returns true when they changed.
       * On the first arrival, writes buffered before any rules were known are
       * replayed through the real matcher so startup writes are never lost.
       */
      const adoptRules = (raw) => {
        const next = compileRules(raw);
        if (next === null) return false;
        if (next.signature === rulesSignature) {
          rules = next;
          return false;
        }
        rules = next;
        rulesSignature = next.signature;
        refused.clear();
        if (earlyWrites.size > 0) {
          for (const [key, value] of earlyWrites) {
            if (!isAllowed(key)) continue;
            if (value === null) {
              pendingSet.delete(key);
              pendingRemove.add(key);
            } else {
              pendingRemove.delete(key);
              pendingSet.set(key, value);
            }
          }
          earlyWrites.clear();
        }
        for (const key of [...pendingSet.keys()]) if (!isAllowed(key)) { pendingSet.delete(key); pendingBase.delete(key); }
        for (const key of [...pendingRemove]) if (!isAllowed(key)) { pendingRemove.delete(key); pendingBase.delete(key); }
        for (const key of [...hostValues.keys()]) if (!isAllowed(key)) hostValues.delete(key);
        return true;
      };

      // ---- remote snapshots ----
      const applySnapshot = (entries, initial, removed = []) => {
        const safe = entries !== null && typeof entries === "object" && !Array.isArray(entries) ? entries : {};
        const tombstones = Array.isArray(removed) ? removed : [];
        const nextKeys = new Set();
        const now = Date.now();
        for (const [key, value] of Object.entries(safe)) {
          if (typeof value !== "string" || value.length > MAX_VALUE_LENGTH || !isAllowed(key)) continue;
          nextKeys.add(key);
          const hadHostValue = hostValues.has(key);
          const previousHostValue = hadHostValue ? hostValues.get(key) : null;
          if (pendingSet.has(key) || pendingRemove.has(key)) {
            const localPendingValue = pendingSet.has(key) ? pendingSet.get(key) : null;
            if (!pendingBase.has(key)) pendingBase.set(key, previousHostValue);
            if (pendingSet.has(key) && localPendingValue === value) {
              // The Host already holds our pending value: the write is confirmed.
              pendingSet.delete(key);
              pendingRemove.delete(key);
              pendingBase.delete(key);
            }
            hostValues.set(key, value);
            continue;
          }
          const previous = rawGet(key);
          if (previous !== value) {
            if (!applyLocal(key, value)) {
              applyFailed.add(key);
              hostValues.set(key, value);
              lastError = `could not apply preference ${key}`;
              lastErrorAt = now;
              continue;
            }
            applyFailed.delete(key);
            hostValues.set(key, value);
            emit({ type: "change", key, value, previous: previous ?? null, source: initial ? "hydrate" : "remote", at: now });
          } else {
            applyFailed.delete(key);
            hostValues.set(key, value);
            if (initial) {
              // Preload already wrote this value; still announce it once so panels
              // that cached a value at module load can refresh after hydration.
              emit({ type: "change", key, value, previous, source: "hydrate", at: now });
            }
          }
        }
        if (initial) {
          for (const key of tombstones) {
            // Tombstones are applied regardless of the current rules: a key whose
            // owner just unregistered is no longer allowed, yet its stale local
            // copy must still go away.
            if (typeof key !== "string" || nextKeys.has(key)) continue;
            if (pendingSet.has(key) || pendingRemove.has(key)) continue;
            const previous = rawGet(key);
            hostValues.delete(key);
            if (previous !== null) {
              if (applyLocal(key, null)) emit({ type: "change", key, value: null, previous, source: "hydrate", at: now });
              else { lastError = `could not remove preference ${key}`; lastErrorAt = now; }
            }
          }
        } else {
          for (const key of knownKeys) {
            if (nextKeys.has(key) || !isAllowed(key)) continue;
            if (pendingSet.has(key)) {
              hostValues.delete(key);
              continue;
            }
            if (pendingRemove.has(key)) { pendingRemove.delete(key); pendingBase.delete(key); hostValues.delete(key); continue; }
            const previous = rawGet(key);
            hostValues.delete(key);
            if (previous !== null) {
              if (applyLocal(key, null)) emit({ type: "change", key, value: null, previous, source: "remote", at: now });
              else { lastError = `could not remove preference ${key}`; lastErrorAt = now; }
            }
          }
          for (const key of tombstones) {
            if (typeof key !== "string" || nextKeys.has(key)) continue;
            if (pendingSet.has(key)) {
              hostValues.delete(key);
              continue;
            }
            if (pendingRemove.has(key)) { pendingRemove.delete(key); pendingBase.delete(key); hostValues.delete(key); continue; }
            const previous = rawGet(key);
            hostValues.delete(key);
            if (previous !== null) {
              if (applyLocal(key, null)) emit({ type: "change", key, value: null, previous, source: "remote", at: now });
              else { lastError = `could not remove preference ${key}`; lastErrorAt = now; }
            }
          }
        }
        hostTombstones.clear();
        for (const key of tombstones) if (typeof key === "string") hostTombstones.add(key);
        knownKeys = nextKeys;
      };

      const getSnapshot = async () => {
        const response = await fetch(PREFERENCES_ROUTE, { method: "GET", credentials: "same-origin" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = await response.json();
        if (body?.ok !== true || body.entries === null || typeof body.entries !== "object") throw new Error("invalid preferences response");
        return {
          revision: Number.isSafeInteger(body.revision) ? body.revision : 0,
          entries: body.entries,
          removed: Array.isArray(body.removed) ? body.removed : [],
          rules: body.rules ?? null,
        };
      };

      // ---- flushing local changes to the Host ----
      const scheduleFlush = (delay = 50) => {
        if (disposed || flushTimer !== undefined) return;
        flushTimer = setTimeout(() => {
          flushTimer = undefined;
          void flush();
        }, delay);
      };
      const flush = async () => {
        if (disposed || flushing || (pendingSet.size === 0 && pendingRemove.size === 0)) return;
        const set = {};
        for (const [key, value] of pendingSet) {
          if (isAllowed(key) && value.length <= MAX_VALUE_LENGTH) set[key] = value;
        }
        const remove = [];
        for (const key of pendingRemove) {
          if (isAllowed(key) && !Object.prototype.hasOwnProperty.call(set, key)) remove.push(key);
        }
        if (Object.keys(set).length === 0 && remove.length === 0) return;
        const base = {};
        for (const key of [...Object.keys(set), ...remove]) {
          if (pendingBase.has(key)) base[key] = pendingBase.get(key);
        }
        flushing = true;
        let failed = false;
        try {
          const response = await fetch(PREFERENCES_ROUTE, {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ set, remove, base }),
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const body = await response.json();
          if (body?.ok !== true || body.entries === null || typeof body.entries !== "object") throw new Error("invalid preferences response");
          if (disposed) return;
          lastError = null;
          const rulesChanged = adoptRules(body.rules ?? null);
          if (Number.isSafeInteger(body.revision) && body.revision > revision) revision = body.revision;
          applySnapshot(body.entries, false, Array.isArray(body.removed) ? body.removed : []);
          // The Host compared our write's base with what was actually stored and
          // reports any value this write overwrote (another window's edit).
          if (Array.isArray(body.conflicts)) {
            for (const item of body.conflicts) {
              if (item === null || typeof item !== "object" || typeof item.key !== "string") continue;
              const inSet = Object.prototype.hasOwnProperty.call(set, item.key);
              if (!inSet && !remove.includes(item.key)) continue;
              reportConflict(
                item.key,
                inSet ? set[item.key] : null,
                typeof item.current === "string" ? item.current : null,
                inSet ? "set" : "remove",
              );
            }
          }
          // Only values the Host actually accepted leave the queue. Edits made
          // while the request was in flight are newer and stay queued.
          let notAccepted = false;
          for (const [key, value] of Object.entries(set)) {
            if (pendingSet.get(key) === value && body.entries[key] !== value) {
              pendingSet.delete(key);
              pendingBase.delete(key);
              refused.add(key);
              lastError = `preference not accepted by host: ${key}`;
              lastErrorAt = Date.now();
              notAccepted = true;
            }
          }
          for (const key of remove) {
            if (!pendingRemove.has(key) || pendingSet.has(key)) continue;
            if (body.entries[key] !== undefined) {
              pendingRemove.delete(key);
              pendingBase.delete(key);
              refused.add(key);
              lastError = `preference removal not accepted by host: ${key}`;
              lastErrorAt = Date.now();
              notAccepted = true;
            } else {
              // A missing entry means the removal is in effect (tombstoned or absent).
              pendingRemove.delete(key);
              pendingBase.delete(key);
            }
          }
          // A newer local edit queued during flight becomes pending against the
          // Host value this request just confirmed; confirmed keys drop their base.
          for (const key of [...Object.keys(set), ...remove]) {
            if (pendingSet.has(key) || pendingRemove.has(key)) {
              pendingBase.set(key, Object.prototype.hasOwnProperty.call(body.entries, key) ? body.entries[key] : null);
            } else {
              pendingBase.delete(key);
            }
          }
          if (!notAccepted) lastSyncAt = Date.now();
          if (rulesChanged) void seedMissingFromLocal();
        } catch (error) {
          failed = true;
          lastError = error?.message ?? String(error);
          lastErrorAt = Date.now();
          retryAfter = Date.now() + 1000;
        } finally {
          flushing = false;
          if (!disposed && (pendingSet.size > 0 || pendingRemove.size > 0)) {
            scheduleFlush(failed ? Math.max(40, retryAfter - Date.now()) : 40);
          }
        }
      };

      // ---- seeding local keys the Host does not know yet ----
      const seedMissingFromLocal = async () => {
        if (disposed || rules === null || !hydrated) return;
        try {
          const snapshot = await getSnapshot();
          if (disposed) return;
          adoptRules(snapshot.rules);
          if (snapshot.revision > revision) {
            revision = snapshot.revision;
            applySnapshot(snapshot.entries, false, snapshot.removed);
          }
          lastPollAt = Date.now();
          const missing = {};
          for (const key of rawKeys()) {
            if (!isAllowed(key) || refused.has(key) || applyFailed.has(key)) continue;
            if (hostTombstones.has(key) || hostValues.has(key)) continue;
            if (pendingSet.has(key) || pendingRemove.has(key)) continue;
            const value = rawGet(key);
            if (typeof value === "string" && value.length <= MAX_VALUE_LENGTH) missing[key] = value;
          }
          const keys = Object.keys(missing);
          if (keys.length === 0) return;
          for (const key of keys) {
            pendingRemove.delete(key);
            pendingBase.set(key, null);
            pendingSet.set(key, missing[key]);
          }
          scheduleFlush(0);
        } catch (error) {
          lastError = error?.message ?? String(error);
          lastErrorAt = Date.now();
        }
      };

      // ---- polling and the out-of-band write fallback ----
      const reconcileLocal = () => {
        if (disposed || !hydrated || flushing || rules === null) return;
        let queued = false;
        const candidates = new Set(rawKeys());
        for (const key of hostValues.keys()) candidates.add(key);
        for (const key of knownKeys) candidates.add(key);
        for (const key of candidates) {
          if (!isAllowed(key) || refused.has(key) || applyFailed.has(key)) continue;
          if (pendingSet.has(key) || pendingRemove.has(key)) continue;
          const local = rawGet(key);
          const hostHas = hostValues.has(key);
          if (local === null) {
            if (hostHas) {
              pendingSet.delete(key);
              pendingBase.set(key, hostValues.get(key) ?? null);
              pendingRemove.add(key);
              queued = true;
            }
          } else if (!hostHas || hostValues.get(key) !== local) {
            if (local.length > MAX_VALUE_LENGTH) continue;
            pendingRemove.delete(key);
            pendingBase.set(key, hostHas ? hostValues.get(key) : null);
            pendingSet.set(key, local);
            queued = true;
          }
        }
        if (queued) scheduleFlush(0);
      };
      const poll = async () => {
        if (disposed || polling || !hydrated || flushing) return;
        polling = true;
        try {
          const snapshot = await getSnapshot();
          if (disposed) return;
          lastPollAt = Date.now();
          if (snapshot.revision > revision) {
            revision = snapshot.revision;
            const rulesChanged = adoptRules(snapshot.rules);
            applySnapshot(snapshot.entries, false, snapshot.removed);
            lastError = null;
            lastSyncAt = Date.now();
            if (rulesChanged) void seedMissingFromLocal();
          }
        } catch (error) {
          // Keep the current values; the next tick retries after the Host is reachable.
          lastError = error?.message ?? String(error);
          lastErrorAt = Date.now();
        } finally {
          polling = false;
        }
      };
      const tick = () => {
        reconcileLocal();
        void poll();
      };
      const startPolling = () => {
        if (pollTimer !== undefined) return;
        pollTimer = setInterval(tick, POLL_INTERVAL_MS);
        window.addEventListener("focus", tick);
      };

      // ---- first snapshot ----
      const hydrate = async () => {
        if (disposed || hydrated) return;
        try {
          const snapshot = await getSnapshot();
          if (disposed) return;
          adoptRules(snapshot.rules);
          if (snapshot.revision > revision) revision = snapshot.revision;
          applySnapshot(snapshot.entries, true, snapshot.removed);
          revision = Math.max(revision, snapshot.revision);
          hydrated = true;
          lastError = null;
          lastSyncAt = Date.now();
          if (pendingSet.size > 0 || pendingRemove.size > 0) scheduleFlush(20);
          if (anchor?.focus) {
            // Give the main window a moment to seed first on the first rollout.
            seedTimer = setTimeout(() => {
              seedTimer = undefined;
              void seedMissingFromLocal();
            }, 1500);
          } else {
            void seedMissingFromLocal();
          }
          startPolling();
        } catch (error) {
          lastError = error?.message ?? String(error);
          lastErrorAt = Date.now();
          if (!disposed) {
            retryTimer = setTimeout(() => {
              retryTimer = undefined;
              void hydrate();
            }, 2000);
          }
        }
      };

      // ---- patched Storage methods ----
      const wrappedSet = function wrappedSharedPreferenceSet(key, value) {
        const result = nativeSet.apply(this, arguments);
        if (!suppress && this === rawStorage) {
          const textKey = String(key);
          if (rules === null) {
            rememberEarly(textKey, String(value));
          } else if (isAllowed(textKey)) {
            refused.delete(textKey);
            queueLocal(textKey, String(value));
          }
        }
        return result;
      };
      const wrappedRemove = function wrappedSharedPreferenceRemove(key) {
        const result = nativeRemove.apply(this, arguments);
        if (!suppress && this === rawStorage) {
          const textKey = String(key);
          if (rules === null) {
            rememberEarly(textKey, null);
          } else if (isAllowed(textKey)) {
            refused.delete(textKey);
            queueLocal(textKey, null);
          }
        }
        return result;
      };
      const wrappedClear = function wrappedSharedPreferenceClear() {
        const cleared = [];
        if (!suppress && this === rawStorage) {
          if (rules === null) {
            for (const key of rawKeys()) rememberEarly(key, null);
            for (const key of knownKeys) rememberEarly(key, null);
          } else {
            for (const key of rawKeys()) if (isAllowed(key) && !cleared.includes(key)) cleared.push(key);
            for (const key of knownKeys) if (isAllowed(key) && !cleared.includes(key)) cleared.push(key);
            for (const key of hostValues.keys()) if (isAllowed(key) && !cleared.includes(key)) cleared.push(key);
          }
        }
        const result = nativeClear.apply(this, arguments);
        if (!suppress && this === rawStorage && rules !== null && cleared.length > 0) {
          for (const key of cleared) {
            refused.delete(key);
            pendingSet.delete(key);
            pendingRemove.add(key);
          }
          if (hydrated) scheduleFlush(30);
        }
        return result;
      };
      proto.setItem = wrappedSet;
      proto.removeItem = wrappedRemove;
      proto.clear = wrappedClear;

      // ---- public API for other plugins ----
      const localRegistrations = new Map();
      const readJsonBody = async (response) => {
        try { return await response.json(); } catch { return null; }
      };
      const absorbServerState = (body) => {
        const before = rulesSignature;
        if (body.rules !== undefined) adoptRules(body.rules ?? null);
        const rulesChanged = rulesSignature !== before;
        if (hydrated && Number.isSafeInteger(body.revision) && body.revision > revision
          && body.entries !== null && typeof body.entries === "object") {
          revision = body.revision;
          applySnapshot(body.entries, false, Array.isArray(body.removed) ? body.removed : []);
        }
        if (hydrated && rulesChanged) void seedMissingFromLocal();
        return rulesChanged;
      };
      const register = (definition) => {
        const source = definition !== null && typeof definition === "object" ? definition : {};
        const id = typeof source.id === "string" ? source.id.trim() : "";
        const keys = Array.isArray(source.keys) ? [...new Set(source.keys.filter((key) => typeof key === "string"))] : [];
        const prefixes = Array.isArray(source.prefixes) ? [...new Set(source.prefixes.filter((prefix) => typeof prefix === "string"))] : [];
        let disposedLocal = false;
        const handle = {
          id,
          keys,
          prefixes,
          dispose() {
            if (disposedLocal) return;
            disposedLocal = true;
            const entry = localRegistrations.get(id);
            if (!entry) return;
            entry.count -= 1;
            if (entry.count <= 0) localRegistrations.delete(id);
          },
        };
        handle.ready = (async () => {
          if (id === "") return { ok: false, error: "invalid registration id" };
          if (keys.length === 0 && prefixes.length === 0) return { ok: false, error: "keys or prefixes required" };
          try {
            const response = await fetch(PREFERENCES_REGISTER_ROUTE, {
              method: "POST",
              credentials: "same-origin",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id, keys, prefixes }),
            });
            const body = await readJsonBody(response);
            if (!response.ok || body?.ok !== true) {
              lastError = typeof body?.error === "string" ? body.error : `registration failed (HTTP ${response.status})`;
              lastErrorAt = Date.now();
              return { ok: false, error: lastError };
            }
            const entry = localRegistrations.get(id) ?? { count: 0 };
            entry.count += 1;
            localRegistrations.set(id, entry);
            absorbServerState(body);
            return {
              ok: true,
              id,
              keys: Array.isArray(body.registration?.keys) ? body.registration.keys : [],
              prefixes: Array.isArray(body.registration?.prefixes) ? body.registration.prefixes : [],
              rejected: Array.isArray(body.rejected) ? body.rejected : [],
            };
          } catch (error) {
            lastError = error?.message ?? String(error);
            lastErrorAt = Date.now();
            return { ok: false, error: lastError };
          }
        })();
        return handle;
      };
      const unregister = async (id) => {
        const text = typeof id === "string" ? id.trim() : "";
        if (text === "") return { ok: false, error: "invalid registration id" };
        try {
          const response = await fetch(PREFERENCES_REGISTER_ROUTE, {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ unregister: true, id: text }),
          });
          const body = await readJsonBody(response);
          if (!response.ok || body?.ok !== true) {
            lastError = typeof body?.error === "string" ? body.error : `unregister failed (HTTP ${response.status})`;
            lastErrorAt = Date.now();
            return { ok: false, error: lastError };
          }
          localRegistrations.delete(text);
          absorbServerState(body);
          return { ok: true, id: text, unregistered: body.unregistered === true };
        } catch (error) {
          lastError = error?.message ?? String(error);
          lastErrorAt = Date.now();
          return { ok: false, error: lastError };
        }
      };
      const onChange = (listener) => {
        if (typeof listener !== "function") return () => {};
        listeners.add(listener);
        return () => { listeners.delete(listener); };
      };
      const diagnostics = () => ({
        apiVersion: API_VERSION,
        hydrated,
        revision,
        rules: rules === null ? null : {
          builtinCount: rules.regexes.length,
          keys: [...rules.keys],
          prefixes: [...rules.prefixes],
          registrations: rules.registrations.map((entry) => ({ id: entry.id, keys: [...entry.keys], prefixes: [...entry.prefixes] })),
        },
        syncedKeys: [...knownKeys],
        pendingSets: [...pendingSet.keys()],
        pendingRemoves: [...pendingRemove],
        conflicts: { count: conflictCount, recent: conflictLog.slice(-10).map((entry) => ({ ...entry })) },
        listeners: listeners.size,
        lastSyncAt: lastSyncAt || null,
        lastPollAt: lastPollAt || null,
        lastError,
        lastErrorAt: lastErrorAt || null,
      });

      const api = Object.freeze({ apiVersion: API_VERSION, register, unregister, onChange, diagnostics });
      const previousGlobal = window.dshMultiWindow;
      const globalHost = previousGlobal !== null && typeof previousGlobal === "object" ? previousGlobal : {};
      const hadOwnPrefs = Object.prototype.hasOwnProperty.call(globalHost, "prefs");
      const previousPrefs = globalHost.prefs;
      globalHost.prefs = api;
      try { window.dshMultiWindow = globalHost; } catch {}
      try { window.dispatchEvent(new CustomEvent(READY_EVENT, { detail: { apiVersion: API_VERSION } })); } catch {}

      void hydrate();
      return () => {
        disposed = true;
        for (const timer of [flushTimer, retryTimer, pollTimer, seedTimer]) {
          if (timer !== undefined) {
            if (timer === pollTimer) clearInterval(timer);
            else clearTimeout(timer);
          }
        }
        flushTimer = undefined;
        retryTimer = undefined;
        pollTimer = undefined;
        seedTimer = undefined;
        window.removeEventListener("focus", tick);
        if (proto.setItem === wrappedSet) proto.setItem = nativeSet;
        if (proto.removeItem === wrappedRemove) proto.removeItem = nativeRemove;
        if (proto.clear === wrappedClear) proto.clear = nativeClear;
        listeners.clear();
        earlyWrites.clear();
        pendingSet.clear();
        pendingRemove.clear();
        pendingBase.clear();
        localRegistrations.clear();
        if (window.dshMultiWindow === globalHost && globalHost.prefs === api) {
          if (hadOwnPrefs) globalHost.prefs = previousPrefs;
          else delete globalHost.prefs;
          if (previousGlobal !== globalHost) {
            try { delete window.dshMultiWindow; } catch {}
          }
        }
      };
    }
    /** Required services: the slot registry, dictionaries, navigation, Session state. */
    const inject = ["slots", "locale", "uiWorkspace", "sessions", "contextMenus", "layout"];
    /**
     * Client plugin body: dictionaries, focus-window launchers, built-in
     * right-click actions, and the target selector for a focus window.
     */
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), "multi-window: dictionaries");
      const t = ctx.locale.bind(NS);
      const anchor = readAnchor();
      const isFocusWindow = anchor.focus === true;
      /**
       * Ask the Node half for a focus window on one target.
       *
       * The Node half owns the window: it resolves this Host's authenticated URL
       * and starts a separate window process on it, so nothing here depends on
       * the browser's popup rules. The title rides along so the window can name
       * itself before its content has loaded. `focus` is the target shape, not
       * a URL state; the Node half turns it into hash keys and a window profile.
       */
      const openFocus = async (target, options = {}) => {
        const query = new URLSearchParams();
        // The title-bar buttons keep the original full multi-window behaviour;
        // right-click "在专注小窗中打开" keeps the chrome-free focus window.
        query.set("focus", options.full === true ? "0" : "1");
        if (target?.kind === "session" && typeof target.id === "string" && target.id !== "") {
          query.set("session", target.id);
          const title = target.title ?? ctx.get("sessions").list.getSnapshot().byId[target.id]?.displayTitle;
          if (typeof title === "string" && title !== "") query.set("title", title);
        } else if (target?.kind === "panel" && typeof target.id === "string" && target.id !== "") {
          query.set("panel", target.id);
          const title = target.title ?? panelLabel(ctx, target.id);
          if (typeof title === "string" && title !== "") query.set("title", title);
        } else if (target?.kind === "settings" && typeof target.id === "string" && target.id !== "") {
          query.set("settings", target.id);
          if (typeof target.title === "string" && target.title !== "") query.set("title", target.title);
        } else if (target?.kind === "env" && typeof target.id === "string" && target.id !== "") {
          // Detached Session panel ("环境") window: always a focused sidecar
          // bound to one Session, with its own profile and window key.
          query.set("env", target.id);
          const title = target.title ?? ctx.get("sessions").list.getSnapshot().byId[target.id]?.displayTitle;
          if (typeof title === "string" && title !== "") query.set("title", title);
        } else {
          return;
        }
        try {
          const response = await fetch(`${OPEN_ROUTE}?${query}`);
          if (!response.ok) {
            const body = await response.json().catch(() => ({}));
            throw new Error(body.error ?? `multi-window: open route failed (${response.status})`);
          }
        } catch (error) {
          console.error("multi-window: cannot open the focus window", error);
          publishFailure({ text: t("toast.openFailed"), seq: ++failureSeq });
        }
      };

      const openEnv = (sessionId, knownTitle) => {
        if (typeof sessionId !== "string" || sessionId === "") return;
        const base = typeof knownTitle === "string" && knownTitle !== ""
          ? knownTitle
          : ctx.get("sessions").list.getSnapshot().byId[sessionId]?.displayTitle;
        const title = typeof base === "string" && base !== ""
          ? `${base} · ${t("env.windowSuffix")}`
          : t("env.windowSuffix");
        return openFocus({ kind: "env", id: sessionId, title });
      };

      ctx.effect(() => installSharedPreferences(anchor), "multi-window: shared preferences");
      ctx.slots.inject("settings.general.group.interaction.item", () => ctx.slots.register({
        name: "settings.general.group.interaction.item",
        id: "multi-window.remember-workspace",
        order: 30,
        locale: NS,
        inject: () => ({}),
      }, RememberWorkspaceSetting));
      ctx.effect(() => ensureFocusStyles(), "multi-window: focus styles");
      ctx.slots.inject("shell.overlay", () => ctx.slots.register({
        name: "shell.overlay",
        id: "multi-window.failure-toast",
        inject: () => ({})
      }, FailureToast));
      // Non-Session main panels have no shared header slot: mount a small
      // launcher straight on the document; it only appears while a global
      // panel is active, and never inside a focus window.
      if (!isFocusWindow) ctx.effect(() => installPanelFocusLauncher(ctx, t, openFocus), "multi-window: panel launcher");
      if (!isFocusWindow) ctx.effect(() => installPanelHoverActions(ctx, t, openFocus), "multi-window: panel hover actions");
      // Conversation page: put the launcher in the real title-row utility slot.
      ctx.slots.inject("conversation.session.header.utilities", () => ctx.slots.register({
        name: "conversation.session.header.utilities",
        id: "multi-window.focus",
        order: 20,
        locale: NS,
        inject: () => ({ openFocus, isFocusWindow })
      }, HeaderFocusButton));
      // Session rows: add one more button to the hover quick-action strip they
      // already own (the strip with the "..." menu, archive and pin buttons).
      ctx.slots.inject("sidebar.workspaces.session.row.action", () => ctx.slots.register({
        name: "sidebar.workspaces.session.row.action",
        id: "multi-window.focus-action",
        order: 300,
        locale: NS,
        inject: () => ({ openFocus })
      }, SessionRowFocusAction));

      installFocusMenus(ctx, t, openFocus, openEnv);

      // A window raised by the Host carries a focus target. Ordinary focus
      // windows keep the official shell and start with the official sidebar
      // collapsed; only the detached Environment window uses a panel-only
      // shell. Then select the requested Session/main panel once registered.
      if (anchor.focus) {
        if (anchor.env) {
          ctx.effect(() => installPanelOnlyFocusShell(anchor), "multi-window: panel-only focus shell");
          ctx.effect(() => installEnvWindow(anchor), "multi-window: env window shell");
        } else {
          ctx.effect(() => installFocusSidebarTier(ctx, t), "multi-window: focus sidebar tiers");
          if (anchor.session !== "") {
            ctx.effect(() => installConversationL2(ctx, t, anchor, openFocus, openEnv), "multi-window: conversation L2");
          }
        }
        if (anchor.settings !== "") {
          ctx.slots.inject("shell.overlay", () => ctx.slots.register({
            name: "shell.overlay",
            id: "multi-window.focus-settings",
            order: 10,
            locale: NS,
            inject: () => ({ anchor })
          }, FocusSettingsView));
        }
      }
      if (anchor.panel !== "") {
        ctx.effect(() => followPanel(ctx, anchor.panel, t), "multi-window: focused panel");
      }
      if (anchor.session !== "") {
        ctx.effect(() => followAnchor(ctx, anchor.session), "multi-window: anchored session");
      }
    }
    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  }
});

//# sourceMappingURL=client.js.map
