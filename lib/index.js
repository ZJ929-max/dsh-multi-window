// dsh-multi-window - Node half.
//
// Serves GET /api/multi-window.open?session=<id>&title=<text>: builds the
// Host's own authenticated URL, then spawns a separate Electron process that
// shows it in a native window. The window loads the real DSH frontend with no
// chrome removed or rewritten.
//
// The window runtime is not shipped in this package and needs no build step.
// DSH's Host runs as `ELECTRON_RUN_AS_NODE=1 <app exe>`, so dirname(process.execPath)
// already contains the whole Electron payload. The first window hard-links that
// payload into a temporary directory and writes a minimal main process into it;
// later windows reuse it.
import { spawn } from "node:child_process";
import { copyFileSync, cpSync, existsSync, linkSync, lstatSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MultiWindowState, windowsDir } from "./state.js";

export const OPEN_PATH = "/api/multi-window.open";
export const SETTINGS_PATH = "/api/multi-window.settings";
export const PREFERENCES_PATH = "/api/multi-window.preferences";
export const PREFERENCES_REGISTER_PATH = "/api/multi-window.preferences.register";
export const name = "multi-window";
export const inject = ["connection"];

const here = dirname(fileURLToPath(import.meta.url));

/** One runtime shared by every window and every Session of this machine. */
export const RUNTIME_DIR = join(tmpdir(), "dsh-multi-window-runtime");

/** Top-level files a bare Electron process needs next to its executable. */
const PAYLOAD = [
  "chrome_100_percent.pak",
  "chrome_200_percent.pak",
  "d3dcompiler_47.dll",
  "dxcompiler.dll",
  "dxil.dll",
  "ffmpeg.dll",
  "icudtl.dat",
  "resources.pak",
  "snapshot_blob.bin",
  "v8_context_snapshot.bin",
  "vk_swiftshader.dll",
  "vk_swiftshader_icd.json",
  "vulkan-1.dll",
  "version",
];

/** The sidecar's package manifest: Electron only looks for a CommonJS entry. */
const APP_MANIFEST = '{"name":"dsh-window","version":"0.1.0","private":true,"main":"main.js"}\n';

// sessionId -> pid of the window this Host already raised for it. The sidecar
// also takes a Chromium single-instance lock per --user-data-dir, so spawning it
// again for a live Session hands the new arguments to the existing window and
// the new process exits: that is a focus request, not a second window.
const running = new Map();

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Existence that does not follow links, so a dangling junction still counts. */
function exists(path) {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Place one payload file in the runtime, preferring a hard link.
 *
 * A hard link costs no disk and no copy time, which is what makes shipping no
 * binaries practical. Link creation is nevertheless privileged on Windows: a
 * process running under a restrictive token (an editor or AV holding the
 * directory, or a sandbox that only allows links between approved roots) gets
 * EPERM even though the file is readable. Falling back to a copy keeps the
 * window working there at the price of the payload's size on disk.
 * @returns "link", "copy" or "reused".
 */
function placeFile(from, to) {
  if (exists(to)) return "reused";
  try {
    linkSync(from, to);
    return "link";
  } catch {
    copyFileSync(from, to);
    return "copy";
  }
}

/**
 * Place the `locales` directory: a junction where the OS allows one, else a copy.
 *
 * A junction costs nothing, but Windows refuses it when the target sits on
 * another volume or the caller's token lacks the privilege. A copy is ~50 MB of
 * small catalogues, which is worth paying to keep the window's UI language.
 * @returns "junction", "copy" or "reused".
 */
function placeDirectory(from, to) {
  if (exists(to)) return "reused";
  try {
    symlinkSync(from, to, "junction");
    return "junction";
  } catch {
    cpSync(from, to, { recursive: true });
    return "copy";
  }
}

/** Replace a generated file so a plugin upgrade also upgrades the window shell. */
function writeGenerated(path, content) {
  writeFileSync(path, content);
}

/**
 * Materialise the window runtime from the Electron payload beside this Host.
 *
 * Idempotent: once the sidecar executable exists the call is a no-op, so every
 * window after the first reuses the same payload.
 * @returns the sidecar executable inside {@link RUNTIME_DIR}.
 * @throws when the payload is not where the running executable lives; the
 *   message is user-facing and `hint` says what to do about it.
 */
function syncRuntimeApp() {
  const resources = join(RUNTIME_DIR, "resources");
  mkdirSync(join(resources, "app"), { recursive: true });
  writeGenerated(join(resources, "app", "main.js"), readFileSync(join(here, "window-main.js")));
  writeGenerated(join(resources, "app", "window-preload.js"), readFileSync(join(here, "window-preload.js")));
  writeGenerated(join(resources, "app", "package.json"), APP_MANIFEST);
}

export function ensureRuntime() {
  const executable = join(RUNTIME_DIR, "dsh-window.exe");
  if (exists(executable)) {
    // The sidecar executable is reusable, but its generated main/preload must
    // follow the installed plugin or upgrades silently keep old window logic.
    syncRuntimeApp();
    return executable;
  }

  const source = dirname(process.execPath);
  // `icudtl.dat` is the cheapest reliable marker that this is an Electron payload.
  if (!exists(join(source, "icudtl.dat"))) {
    const error = new Error(`no Electron payload next to ${process.execPath}`);
    error.hint = "start a window from the DSH desktop app, or point DSH_MULTI_WINDOW_EXE at an Electron executable";
    throw error;
  }

  mkdirSync(RUNTIME_DIR, { recursive: true });
  for (const entry of PAYLOAD) {
    const from = join(source, entry);
    // A build may legitimately omit an optional payload file; only the files
    // Electron refuses to start without are required.
    if (!exists(from)) continue;
    placeFile(from, join(RUNTIME_DIR, entry));
  }
  // Hard links have no canonical name, so the sidecar may be called anything.
  placeFile(process.execPath, executable);

  syncRuntimeApp();

  // `locales` only decides the UI language of Chromium's own chrome and of the
  // file pickers; a failure here must not cost the window itself.
  try {
    placeDirectory(join(source, "locales"), join(RUNTIME_DIR, "locales"));
  } catch {
    // The window still loads; only native labels may fall back to English.
  }

  if (!exists(executable)) {
    const error = new Error(`cannot build the window runtime in ${RUNTIME_DIR}`);
    error.hint = "check that the temporary directory is writable and has room for the Electron payload";
    throw error;
  }
  return executable;
}

/**
 * The sidecar executable.
 *
 * `DSH_MULTI_WINDOW_EXE` wins so a developer can point at any Electron build;
 * otherwise the shared temporary runtime is bootstrapped on first use.
 * @returns the path to the executable.
 */
export function windowExecutable() {
  const configured = process.env.DSH_MULTI_WINDOW_EXE;
  if (configured !== undefined && configured !== "") return configured;
  return ensureRuntime();
}

/** One Chromium profile per window, so two windows never share a user-data dir. */
export function windowProfile(session) {
  const safe = session.replace(/[^A-Za-z0-9_.-]/gu, "_").slice(0, 64);
  return join(tmpdir(), "dsh-multi-window", safe === "" ? "shell" : safe);
}

export function spawnWindow(executable, url, profile, onExit, meta) {
  mkdirSync(profile, { recursive: true });
  // The Host itself runs under ELECTRON_RUN_AS_NODE=1 (DSH uses one executable
  // for both roles). A child inherits it and would start as Node, fail to load
  // the app and exit silently, so the variable is removed for the sidecar.
  const environment = { ...process.env };
  delete environment.ELECTRON_RUN_AS_NODE;
  if (meta !== undefined) {
    environment.DSH_MW_STATE_FILE = meta.stateFile;
    environment.DSH_MW_WINDOW_META = JSON.stringify(meta);
  }
  const child = spawn(executable, [`--user-data-dir=${profile}`, "--no-sandbox", url], {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
    env: environment,
  });
  if (typeof onExit === "function") child.on("exit", onExit);
  child.unref();
  return child.pid;
}

/**
 * Resolve the Host's authenticated local entry URL through the rc.4 public
 * `webserver/entry-url` event. Upstream 0.1.0 called
 * `connection.authenticatedUrl()`, which is no longer exposed on the
 * `connection` service in DSH 0.3.0-rc.4.
 */
export function collectAuthenticatedUrl(ctx, webServer) {
  const base = webServer.getOrigin();
  const entries = [];
  ctx.emit(webServer, "webserver/entry-url", base, entries);
  const expected = new URL(base);
  const match = entries.find((entry) => {
    try {
      const candidate = new URL(entry.url);
      return candidate.origin === expected.origin
        && candidate.pathname === expected.pathname
        && candidate.searchParams.has("token");
    } catch {
      return false;
    }
  });
  if (match === undefined) {
    const error = new Error("the Host did not provide an authenticated local entry URL");
    error.hint = "start the window from the official DSH desktop Host; check that its browser authentication provider is active";
    throw error;
  }
  return match.url;
}

export function openWindowResponse(ctx, request, store, options = {}) {
  const url = new URL(request.url);
  const sessions = url.searchParams.getAll("session");
  const panels = url.searchParams.getAll("panel");
  const settingsList = url.searchParams.getAll("settings");
  const envs = url.searchParams.getAll("env");
  if (sessions.length > 1 || sessions[0] === "") {
    return Response.json({ error: "session must appear at most once" }, { status: 400 });
  }
  if (panels.length > 1 || panels[0] === "") {
    return Response.json({ error: "panel must appear at most once" }, { status: 400 });
  }
  if (settingsList.length > 1 || settingsList[0] === "") {
    return Response.json({ error: "settings must appear at most once" }, { status: 400 });
  }
  if (envs.length > 1 || envs[0] === "") {
    return Response.json({ error: "env must appear at most once" }, { status: 400 });
  }
  const session = sessions[0];
  const panel = panels[0];
  const settings = settingsList[0];
  const env = envs[0];
  if ([session, panel, settings, env].filter((value) => value !== undefined).length > 1) {
    return Response.json({ error: "only one of session, panel, settings and env may be given" }, { status: 400 });
  }
  // Panel and settings keys are opaque slot ids. Reject punctuation that has
  // no business in a URL hash or a filesystem-safe window profile; they come
  // from our own client, never from a remote page.
  for (const [name, value] of [["panel", panel], ["settings", settings], ["env", env]]) {
    if (value !== undefined && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/u.test(value)) {
      return Response.json({ error: `${name} is not a valid target id` }, { status: 400 });
    }
  }
  const titles = url.searchParams.getAll("title");
  if (titles.length > 1) return Response.json({ error: "title must appear once" }, { status: 400 });
  const title = titles[0];
  // Title-bar buttons restore the original multi-window experience by passing
  // `focus=0`. Omission keeps the focused window default for older calls.
  const focusQuery = url.searchParams.getAll("focus");
  if (focusQuery.length > 1 || (focusQuery[0] !== undefined && focusQuery[0] !== "0" && focusQuery[0] !== "1")) {
    return Response.json({ error: "focus must be 0 or 1, once" }, { status: 400 });
  }
  // The detached environment window is always a focused, chrome-free view.
  const focus = env !== undefined ? true : focusQuery[0] !== "0";
  const windowMode = focus ? "focus" : "full";
  // One sidecar window per target and mode: a Session may have its full
  // multi-window and its focus window side by side, and each is focused when
  // requested again. The detached Environment window has its own key/profile.
  const windowKey = env !== undefined ? `env:${env}`
    : session !== undefined ? `${windowMode}:session:${session}`
      : panel !== undefined ? `${windowMode}:panel:${panel}`
        : settings !== undefined ? `${windowMode}:settings:${settings}` : undefined;
  const targetKey = env !== undefined ? `env:${env}`
    : (session ?? (panel !== undefined ? `panel:${panel}` : settings !== undefined ? `settings:${settings}` : "default"));
  const windowProfileKey = env !== undefined ? `env:${env}` : (focus ? `focus:${targetKey}` : targetKey);
  const recordName = windowProfileKey.replace(/[^A-Za-z0-9_.-]/gu, "_").slice(0, 64) + ".json";
  const recordFile = store !== undefined && typeof store.dir === "string"
    ? join(windowsDir(store.dir), recordName)
    : undefined;

  const webServer = ctx.get("webServer");
  if (webServer === undefined) {
    return Response.json({ error: "the Web host is unavailable" }, { status: 503 });
  }

  let executable;
  try {
    executable = windowExecutable();
  } catch (error) {
    return Response.json(
      { error: `the window runtime is unavailable: ${error.message}`, hint: error.hint ?? "see the plugin README" },
      { status: 503 },
    );
  }
  if (!existsSync(executable)) {
    return Response.json(
      { error: `the window executable is missing: ${executable}`, hint: "clear DSH_MULTI_WINDOW_EXE or reinstall the plugin" },
      { status: 503 },
    );
  }

  let target;
  try {
    target = new URL(collectAuthenticatedUrl(ctx, webServer));
  } catch (error) {
    return Response.json(
      { error: `the window runtime is unavailable: ${error.message}`, hint: error.hint ?? "see the plugin README" },
      { status: 503 },
    );
  }
  if (windowKey !== undefined) {
    const anchor = new URLSearchParams();
    if (env !== undefined) {
      anchor.set("dsh-window", env);
      anchor.set("dsh-env", "1");
    } else if (session !== undefined) anchor.set("dsh-window", session);
    else if (panel !== undefined) anchor.set("dsh-panel", panel);
    else if (settings !== undefined) anchor.set("dsh-settings", settings);
    if (focus) anchor.set("dsh-focus", "1");
    if (title !== undefined && title !== "") anchor.set("title", title);
    target.hash = anchor.toString();
  }

  const meta = store !== undefined && windowKey !== undefined && recordFile !== undefined
    ? {
        key: windowKey,
        profileKey: windowProfileKey,
        stateFile: store.file,
        recordFile,
        hostPid: process.pid,
        target: {
          session: session ?? "",
          panel: panel ?? "",
          settings: settings ?? "",
          env: env ?? "",
          focus: focus ? "1" : "0",
        },
        title: title ?? "",
        geometry: options.geometry,
      }
    : undefined;

  let pid;
  let focused = false;
  try {
    const known = windowKey === undefined ? undefined : running.get(windowKey);
    if (known !== undefined && alive(known)) {
      // The existing window keeps the record; this spawn only forwards focus, so
      // it gets no exit handler that could clear the live target's entry.
      spawnWindow(executable, target.href, windowProfile(windowProfileKey), undefined, meta);
      focused = true;
      pid = known;
    } else {
      let started;
      const onExit =
        windowKey === undefined
          ? undefined
          : () => {
              // Only clear this attempt: a target may already have a newer window
              // and a late exit event must not delete that record.
              if (running.get(windowKey) === started) running.delete(windowKey);
            };
      started = spawnWindow(executable, target.href, windowProfile(windowProfileKey), onExit, meta);
      pid = started;
      if (windowKey !== undefined && pid !== undefined) running.set(windowKey, pid);
    }
  } catch (error) {
    return Response.json({ error: `cannot start the window: ${String(error)}` }, { status: 500 });
  }
  return Response.json({ url: target.href, session: env ?? session, panel, settings, env, pid, focused, focus });
}

async function readJson(request) {
  try {
    const text = await request.text();
    return text === "" ? {} : JSON.parse(text);
  } catch {
    return null;
  }
}

async function settingsResponse(request, store) {
  if (request.method === "GET" || request.method === "HEAD") {
    return Response.json({ ok: true, settings: store.settingsSnapshot() });
  }
  if (request.method !== "POST") return Response.json({ ok: false, error: "method not allowed" }, { status: 405 });
  const body = await readJson(request);
  if (body === null || typeof body !== "object" || typeof body.rememberWorkspace !== "boolean") {
    return Response.json({ ok: false, error: "rememberWorkspace must be a boolean" }, { status: 400 });
  }
  const settings = await store.updateSettings({ rememberWorkspace: body.rememberWorkspace });
  return Response.json({ ok: true, settings });
}

async function preferencesResponse(request, store) {
  if (request.method === "GET" || request.method === "HEAD") {
    return Response.json({ ok: true, ...store.preferencesSnapshot() });
  }
  if (request.method !== "POST") return Response.json({ ok: false, error: "method not allowed" }, { status: 405 });
  const body = await readJson(request);
  if (body === null || typeof body !== "object") {
    return Response.json({ ok: false, error: "invalid preferences payload" }, { status: 400 });
  }
  const snapshot = await store.updatePreferences(body);
  return Response.json({ ok: true, ...snapshot });
}

/**
 * Third-party plugins declare (or revoke) their own preference keys here.
 * The declaration is stored with the shared state and broadcast through each
 * preferences snapshot, so every window uses the same rule set.
 */
async function preferencesRegisterResponse(request, store) {
  if (request.method !== "POST") return Response.json({ ok: false, error: "method not allowed" }, { status: 405 });
  const body = await readJson(request);
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ ok: false, error: "invalid registration payload" }, { status: 400 });
  }
  const result = body.unregister === true
    ? await store.unregisterPreferences(body.id)
    : await store.registerPreferences(body);
  return Response.json(result, { status: result.ok === false ? 400 : 200 });
}

function restoreQuery(record) {
  const target = record !== null && typeof record.target === "object" && record.target !== null ? record.target : {};
  const params = new URLSearchParams();
  if (typeof target.env === "string" && target.env !== "") {
    params.set("env", target.env);
  } else if (typeof target.session === "string" && target.session !== "") {
    params.set("session", target.session);
    if (target.focus === "0") params.set("focus", "0");
  } else if (typeof target.panel === "string" && target.panel !== "") {
    params.set("panel", target.panel);
    if (target.focus === "0") params.set("focus", "0");
  } else if (typeof target.settings === "string" && target.settings !== "") {
    params.set("settings", target.settings);
    if (target.focus === "0") params.set("focus", "0");
  } else {
    return null;
  }
  if (typeof record.title === "string" && record.title !== "") params.set("title", record.title);
  return params;
}

/**
 * Reopen the sidecar windows that were present at the last exit.
 *
 * Records are written by each sidecar (bounds, target, pid) and removed on a
 * normal close. A live pid belongs to a sidecar that is already open (for
 * example during a plugin hot reload), so it is never duplicated. If the
 * Host's web server is not ready yet, retry briefly rather than dropping the
 * workspace.
 */
function restoreWorkspace(ctx, store) {
  let cancelled = false;
  let timer;
  let attempts = 0;
  const attempt = async () => {
    if (cancelled || timer !== undefined) return;
    if (!store.settingsSnapshot().rememberWorkspace) {
      // The previous exit had "remember workspace" switched off. Drop that
      // stale snapshot so turning the option back on later cannot resurrect it.
      store.clearWindowRecords();
      return;
    }
    const records = store.listWindowRecords();
    const pending = [];
    let waitingForOldSidecars = false;
    for (const record of records) {
      if (Number.isSafeInteger(record.pid) && record.pid > 0 && alive(record.pid)) {
        // Same Host process = a hot reload; the window is already open.
        // A different Host pid = the previous Host exited; that sidecar is
        // monitoring the old pid and will quit shortly so we can reopen it
        // with the new Host's port/token and the saved geometry.
        if (record.hostPid !== process.pid) waitingForOldSidecars = true;
        continue;
      }
      const known = running.get(record.key);
      if (known !== undefined && alive(known)) continue;
      pending.push(record);
    }
    if (pending.length === 0) {
      if (waitingForOldSidecars) {
        attempts += 1;
        if (attempts <= 12) {
          timer = setTimeout(() => { timer = undefined; void attempt(); }, 700);
        } else {
          for (const record of records) {
            if (Number.isSafeInteger(record.pid) && record.pid > 0 && alive(record.pid) && record.hostPid !== process.pid) {
              try { process.kill(record.pid); } catch {}
            }
          }
          timer = setTimeout(() => { timer = undefined; attempts = 0; void attempt(); }, 500);
        }
      }
      return;
    }
    if (ctx.get("webServer") === undefined) {
      attempts += 1;
      if (attempts <= 30) timer = setTimeout(() => { timer = undefined; void attempt(); }, 1000);
      return;
    }
    let retry = false;
    for (const record of pending) {
      if (cancelled) return;
      const query = restoreQuery(record);
      if (query === null) continue;
      const request = new Request(`http://127.0.0.1${OPEN_PATH}?${query.toString()}`);
      const geometry = record.bounds !== null && typeof record.bounds === "object"
        ? { bounds: record.bounds, maximized: record.maximized === true }
        : undefined;
      const response = await openWindowResponse(ctx, request, store, { geometry });
      if (!response.ok) retry = true;
    }
    if (retry) {
      attempts += 1;
      if (attempts <= 30) timer = setTimeout(() => { timer = undefined; void attempt(); }, 1500);
    } else if (waitingForOldSidecars) {
      attempts += 1;
      if (attempts <= 12) timer = setTimeout(() => { timer = undefined; void attempt(); }, 700);
    }
  };
  timer = setTimeout(() => { timer = undefined; void attempt(); }, 800);
  return () => {
    cancelled = true;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
}

export function apply(ctx) {
  const store = new MultiWindowState();
  ctx.effect(
    () =>
      ctx.connection.fetch.register({
        path: OPEN_PATH,
        methods: ["GET"],
        requestBody: "buffered",
        fetch: (request) => openWindowResponse(ctx, request, store),
      }),
    "multi-window: open route",
  );
  ctx.effect(
    () =>
      ctx.connection.fetch.register({
        path: SETTINGS_PATH,
        methods: ["GET", "POST"],
        requestBody: "buffered",
        fetch: (request) => settingsResponse(request, store),
      }),
    "multi-window: settings route",
  );
  ctx.effect(
    () =>
      ctx.connection.fetch.register({
        path: PREFERENCES_PATH,
        methods: ["GET", "POST"],
        requestBody: "buffered",
        fetch: (request) => preferencesResponse(request, store),
      }),
    "multi-window: preferences route",
  );
  ctx.effect(
    () =>
      ctx.connection.fetch.register({
        path: PREFERENCES_REGISTER_PATH,
        methods: ["POST"],
        requestBody: "buffered",
        fetch: (request) => preferencesRegisterResponse(request, store),
      }),
    "multi-window: preferences registration route",
  );
  ctx.effect(() => restoreWorkspace(ctx, store), "multi-window: restore workspace");
}
