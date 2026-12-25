# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Fork changes — 2026-12-25 (local rc4.6)

### Added

- **Open preference bridge for third-party plugins**: `window.dshMultiWindow.prefs`
  (`apiVersion: 1`) now exposes `register({ id, keys, prefixes })`, `unregister(id)`,
  `onChange(listener)` and `diagnostics()`, plus the `dsh-multi-window:ready` and
  `dsh-multi-window:preference` DOM events.
- Host route `POST /api/multi-window.preferences.register` stores each owner's declaration in
  `state.json` (`preferences.registrations`, state `version: 2`). Declarations are broadcast
  to every window with the preferences snapshot; overlapping keys/prefixes from another
  owner are rejected with `reason: "claimed"` and the current `owner`.
- `change` events with `source: "hydrate" | "remote"`, including one hydrate event per
  snapshot key even when the preload already wrote the same value, so mounted panels can
  refresh cached preferences.
- `conflict` events: each client write carries its last-known Host value as `base`; when
  the Host finds another window's value in place it still applies the write
  (last-write-wins) but reports what was overwritten in `conflicts` and the client emits
  `{ type: "conflict", key, local, remote, pending, resolution: "local-overwrote" }`.
- `DEV-ADAPTER.md`: third-party integration guide with API reference, limits, conflict
  handling and recipes for non-localStorage stores.

### Changed

- The built-in preference rule list now lives only in the Host (`lib/state.js`) and is
  shipped to windows as `rules` in every snapshot; the client compiles those patterns and
  the registered keys/prefixes dynamically instead of keeping a second built-in copy.
- `Storage.prototype.setItem/removeItem/clear` writes made before the first snapshot are
  buffered and replayed through the real rules; stable storage can also be written via
  property assignment or `delete localStorage.foo`, which the bridge now reconciles on each
  poll tick (within about 1.5 s) and uploads, including out-of-band deletions.
- Pending writes stay queued until the Host actually accepts them; edits made while a
  request is in flight are kept as a newer pending value; rejected keys are reported in
  `diagnostics().lastError` instead of retrying forever.
- Sidecar preload snapshot is now `{ entries, removed, revision }`: `window-preload.js`
  removes tombstoned keys before writing entries and still accepts the legacy plain map.
- Unregistering an owner now leaves tombstones for the keys it loses, and client windows
  apply tombstones even when a key's rule is gone; stale local copies on every window are
  removed on the next sync instead of lingering with no owner.
- `README.md`, `README.en.md`, `FORK-NOTES.md` and `AI-DISCLOSURE.md` updated for rc4.6.

## Fork changes — 2026-12-23 (local rc4.5)

### Changed

- **Focus-window sidebar tiers corrected to match the maintainer's intended look**:
  ordinary focus windows now default to the fully hidden 0px sidebar (same visual result as
  the main window's collapsed sidebar). A small official-style toggle at the top-left switches
  between `hidden` (0px) and `rail` — the official 56px collapsed icon rail is treated as the
  focus window's "expanded" state. The official shortcut can still expand the full 280px
  sidebar; the custom tier steps aside while it is open and returns to hidden when collapsed.
- `installFocusSidebarTier(ctx, t)` supersedes the one-shot `installDefaultCollapsedSidebar`;
  `restore`/layout/keyboard behavior still belongs to DSH's official `layout` service.

## Fork changes — 2026-12-22 (local rc4.4)

### Changed

- **Focus windows use the official collapsed sidebar instead of hiding it**:
  ordinary focus windows no longer apply the custom hide-all frame shell or force
  `grid-template-columns` to zero. The page keeps the official sidebar column and starts it
  collapsed in the official 56px icon-rail state via `ctx.layout.toggleSidebar()` once per
  window load; the official "Open sidebar" button can expand it at any time and the plugin
  does not collapse it again. The right sidebar is no longer force-hidden either and stays
  closed by default.
- The detached Environment window keeps its panel-only renderer and still hides all frame
  chrome; its shell helper is renamed `installPanelOnlyFocusShell`.

## Fork changes — 2026-12-22 (local rc4.3)

### Added

- **More-menu panel hover action**: unpinned panel rows inside the sidebar More menu
  (`sidebar.panellist.actions`) now get the same small-window focus button on hover, placed
  left of the native pin button. Action rows such as "Browse plugins" and "Create your
  plugin" are untouched; right-click still works.
- **Remember multi-window workspace**: native-style toggle under Settings → General →
  Interaction & shortcuts (host slot `settings.general.group.interaction.item`). It records
  open sidecar targets plus position, size and maximized state; a normal window close removes
  its record; Host exit keeps the last snapshot; the next Host start restores them with fresh
  auth URLs. Default on; when off at startup, stale records are discarded.
- **Shared front-end preferences across windows**: Host routes
  `GET/POST /api/multi-window.preferences` backed by `~/.dsh/multi-window/state.json`.
  Curated preference keys (including DrawAI's `dsh-drawai.prefs`, DSH keybindings, workspace
  view, terminal shell and similar) sync bidirectionally between the main window and all
  sidecars. New sidecars are seeded in preload before page scripts; open windows poll every
  1.5 s. Deletions use tombstones. Window/session UI state is excluded.

### Changed

- `lib/window-main.js` persists per-window bounds/target records, restores clamped geometry,
  and exits a sidecar while preserving its record when its Host pid disappears.
- `lib/state.js` added as the Host-owned shared state store (settings, preferences, window
  records) with atomic JSON writes.
- Installed plugin version is now `0.1.0-rc4.3`; docs, fork notes and disclosure updated.

### Fixed

- Hover focus action on unpinned More-menu panels no longer has to be reached only through
  right-click.
- Front-end-only preferences set in one window (for example DrawAI's canvas appearance and
  default shape/colour) no longer diverge from other windows.

## Fork changes — 2026-12-21 (based on upstream 0.1.0 / local rc4.2)

### Added (later snapshot: L3 detached Environment + L2 conversation declutter)

- **独立环境小窗 / detached Environment window**: new `env` target for
  `/api/multi-window.open` bound to a Session, always focused, own `env:` profile/key, window
  about 392×760, unparented and not always-on-top. It renders only the Session's Environment
  panel (`ui-session-panel`, including subagents / shared tasks / background jobs) and can be
  moved outside the main window or to another display. Entry via the `环境` button in a
  conversation focus window, right-click on the Environment panel background/header
  ("在独立小窗中打开环境"), or the focus window `⋯` menu.
- **Conversation focus window L2 simplification**: the Environment panel is moved out of the
  conversation focus window by default; bottom stats/context meter/diagnostic badge are hidden;
  PTC mode, undo/redo/snapshot, session panel toggle and Chat/Trace/Stats tabs are folded into
  a themed `⋯` popover that still operates the original mounted native controls. The popover
  also exposes "open Environment in separate window", "open in full multi-window" and the
  native Session menu.
- Focus-window native menu bars auto-hide; Alt reveals them temporarily. Full multi-window and
  main window menu bars are unchanged.
- `lib/window-preload.js` forwards `env`; html gets `data-dsh-multi-window-env`; the detached
  window suppresses the experimental NodeJS diagnostics badge.
- Longer notes in `FORK-NOTES.md`; verification status in `AI-DISCLOSURE.md`.

### Added

- **专注小窗 (focus window)** targets `panel` and `settings` alongside `session`; focus
  windows hide the left sidebar, right sidebar and global navigation and show only the target
  page plus its own slim title bar. Window size and topmost state are unchanged.
- **多窗口 (full multi-window)** buttons in the conversation title bar and at the top-right of
  global panels (`focus=0`); the original complete DSH UI is kept. Focus and full modes use
  separate window profiles and running records.
- Context-menu entry **在专注小窗中打开 (Open in focus window)** for Session rows, the
  Session title-bar `…` menu, sidebar global panels, More-menu panel items, settings sections
  and the Settings menu item, using DSH's `contextMenus` targets where available.
- Hover action in Session rows via the native `sidebar.workspaces.session.row.action` slot.
- Hover action on pinned sidebar global-panel rows (DOM enhancement; hidden in the collapsed
  rail and positioned beside the existing unpin action).
- `lib/window-preload.js` to pass only the target id and title through preload, plus a
  bounded 45-second Session anchoring correction loop and runtime refresh on every open.
- Documentation for the fork (`FORK-NOTES.md`, `AI-DISCLOSURE.md`, rewritten bilingual
  READMEs).

### Changed

- `/api/multi-window.open` accepts `focus=0|1` and the new `env=<sessionId>` target (always
  focused); omitted `focus` defaults to a focus window for backward compatibility with
  earlier fork clients.
- `window-main.js` gives `dsh-focus=1` windows `autoHideMenuBar` and hides the menu bar until
  Alt; `dsh-env=1` windows use the smaller 392×760 Environment layout.
- `connection.authenticatedUrl()` fallback via `webserver/entry-url` for DSH `0.3.0-rc.4`.
- The old standalone legacy Session menu item was replaced by built-in `contextMenus` entries.
- Fork metadata: repository URLs point to `ZJ929-max/dsh-multi-window`; fork modifications
  are released under MPL-2.0; upstream MIT notice is kept in `LICENSE-MIT`.

## 0.1.0 — 2026-11-07

### Added

- **Open in new window** entry in the Session context menu: one native Electron window
  per Session, loading the same DSH frontend with nothing trimmed.
- `GET /api/multi-window.open` raises a window and answers `{url, session, pid, focused}`.
  Choosing a Session whose window is still alive focuses that window instead of
  opening a second one.
- The window title follows the Session's `displayTitle` and is locked against
  later page-title changes.
- Windows stagger their positions automatically, derived from a hash of the
  session id, and are clamped to the screen.
- Window chrome — title bar, menu bar and background — follows DSH's own light/dark
  theme rather than the operating system's.
- One browser profile directory per window, so sign-in state, local storage and
  scroll position stay independent.
- The client anchors a new window to its Session with a bounded correction loop
  (300ms interval, 8s budget; stops after 3s of stability or on the first user
  gesture).
- Runtime bootstrap on first use: the Host's own Electron payload is hard-linked
  into the system temporary directory, falling back to copying where links are
  refused. No network access, no build step, and the package ships no binaries.
- Links opened inside a window are handed to the default system browser.
- `scripts/install.ps1` and `scripts/uninstall.ps1` with profile backup, a
  CLI-first install path and a `package.json` fallback.
- Documentation in Chinese and English.
