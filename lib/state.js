// dsh-multi-window — shared Host state.
//
// The sidecar windows are separate Electron processes with their own Chromium
// profiles, while the main Desktop window uses a custom `dsh-app://` origin.
// Browser localStorage is therefore partitioned by design. This module keeps
// the small, explicitly preferred part of that state in one Host-owned file so
// every window sees the same front-end preferences and so the next launch can
// rebuild the multi-window workspace.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const STATE_VERSION = 2;
export const DEFAULT_REMEMBER_WORKSPACE = true;
export const MAX_PREFERENCE_KEY_LENGTH = 512;
export const MAX_PREFERENCE_VALUE_LENGTH = 2_000_000;

const MAX_REGISTRATIONS = 100;
const MAX_KEYS_PER_REGISTRATION = 64;
const MAX_PREFIXES_PER_REGISTRATION = 32;
const REGISTRATION_ID_PATTERN = /^@?[A-Za-z0-9][A-Za-z0-9._@:/-]{0,127}$/u;
const REGISTERED_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:@/-]{0,511}$/u;

/** Preferences that are user-visible settings, never per-window transient UI state. */
const SHARED_PREFERENCE_PATTERNS = [
  /^dsh-[a-z0-9-]+\.prefs$/u,
  /^dsh\.keybindings\.v1$/u,
  /^dsh\.workspace\.view\./u,
  /^dsh\.terminal\.shell$/u,
  /^dsh\.sessionPanel\.sectionOrder$/u,
  /^dsh\.sidebar-files\.workspace-search\.v1$/u,
  /^dsh\.schedule\.recent-time-zones\.v1$/u,
  /^dsh\.agent-preset\.composer-notice-dismissed$/u,
  /^dsh\.forge\.worktreeNamePrefixed$/u,
  /^dsh-better-ui-motion\.settings\.v1$/u,
  /^dsh-undo-savepoint-keys$/u,
  /^ofm[.:]/u,
];

/**
 * The single source of truth for which keys the bridge may carry.
 *
 * Host and Client used to keep separate copies of the built-in patterns. Now the
 * built-in list lives only here and is shipped to every window with each
 * preferences snapshot; third-party plugins add exact keys / prefixes through
 * registerPreferences() instead of editing this file.
 */
export function isSharedPreferenceKey(key, registrations = []) {
  if (typeof key !== "string" || key.length === 0 || key.length > MAX_PREFERENCE_KEY_LENGTH) return false;
  if (SHARED_PREFERENCE_PATTERNS.some((pattern) => pattern.test(key))) return true;
  if (!Array.isArray(registrations)) return false;
  for (const registration of registrations) {
    if (registration === null || typeof registration !== "object") continue;
    if (Array.isArray(registration.keys) && registration.keys.some((candidate) => candidate === key)) return true;
    if (Array.isArray(registration.prefixes)
      && registration.prefixes.some((prefix) => typeof prefix === "string" && prefix !== "" && key.startsWith(prefix))) return true;
  }
  return false;
}

/** Keep only well-formed registrations read back from disk; never throw on bad data. */
function readRegistrations(raw) {
  const result = [];
  if (!Array.isArray(raw)) return result;
  for (const entry of raw) {
    if (result.length >= MAX_REGISTRATIONS) break;
    const source = plainObject(entry);
    const id = typeof source.id === "string" ? source.id.trim() : "";
    if (!REGISTRATION_ID_PATTERN.test(id)) continue;
    if (result.some((existing) => existing.id === id)) continue;
    const keys = [];
    for (const key of Array.isArray(source.keys) ? source.keys : []) {
      if (typeof key === "string" && key.length <= MAX_PREFERENCE_KEY_LENGTH && REGISTERED_KEY_PATTERN.test(key)
        && !keys.includes(key) && keys.length < MAX_KEYS_PER_REGISTRATION) keys.push(key);
    }
    const prefixes = [];
    for (const prefix of Array.isArray(source.prefixes) ? source.prefixes : []) {
      if (typeof prefix === "string" && prefix.length >= 4 && prefix.length <= 256 && REGISTERED_KEY_PATTERN.test(prefix)
        && /[.:\-_/]$/u.test(prefix) && !prefixes.includes(prefix) && prefixes.length < MAX_PREFIXES_PER_REGISTRATION) prefixes.push(prefix);
    }
    if (keys.length === 0 && prefixes.length === 0) continue;
    result.push({ id, keys, prefixes });
  }
  return result;
}

/** Does `value` (a key or a prefix) overlap what `owner` already declared? */
function overlapsRegistration(owner, value, isPrefix) {
  if (!isPrefix) {
    return owner.keys.includes(value) || owner.prefixes.some((prefix) => value.startsWith(prefix));
  }
  return owner.keys.some((key) => key.startsWith(value))
    || owner.prefixes.some((prefix) => prefix.startsWith(value) || value.startsWith(prefix));
}

export function stateDirFromEnv(env = process.env) {
  const override = env.DSH_MULTI_WINDOW_STATE_DIR;
  if (typeof override === "string" && override.trim() !== "") return override;
  return join(homedir(), ".dsh", "multi-window");
}

export function stateFile(dir) {
  return join(dir, "state.json");
}

export function windowsDir(dir) {
  return join(dir, "windows");
}

function plainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function normalizeState(raw) {
  const source = plainObject(raw);
  const settings = plainObject(source.settings);
  const preferences = plainObject(source.preferences);
  const registrations = readRegistrations(preferences.registrations);
  const entries = {};
  for (const [key, value] of Object.entries(plainObject(preferences.entries))) {
    if (isSharedPreferenceKey(key, registrations) && typeof value === "string" && value.length <= MAX_PREFERENCE_VALUE_LENGTH) {
      entries[key] = value;
    }
  }
  const removed = Array.isArray(preferences.removed)
    ? [...new Set(preferences.removed.filter((key) => isSharedPreferenceKey(key, registrations)))].slice(-2000)
    : [];
  return {
    version: STATE_VERSION,
    settings: {
      rememberWorkspace: settings.rememberWorkspace !== false,
    },
    preferences: {
      revision: Number.isSafeInteger(preferences.revision) && preferences.revision >= 0 ? preferences.revision : 0,
      entries,
      removed,
      registrations,
    },
    updatedAt: Number.isFinite(source.updatedAt) ? source.updatedAt : 0,
  };
}

function writeJsonAtomic(file, value) {
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(temp, JSON.stringify(value, null, 2) + "\n", "utf8");
  renameSync(temp, file);
}

export class MultiWindowState {
  constructor(dir = stateDirFromEnv()) {
    this.dir = dir;
    this.file = stateFile(dir);
    this.data = this.load();
    this.writeChain = Promise.resolve();
  }

  load() {
    try {
      if (!existsSync(this.file)) return normalizeState(null);
      return normalizeState(JSON.parse(readFileSync(this.file, "utf8")));
    } catch (error) {
      console.warn("multi-window: ignoring unreadable shared state", error?.message ?? error);
      return normalizeState(null);
    }
  }

  persist() {
    this.data.updatedAt = Date.now();
    const snapshot = JSON.stringify(this.data);
    this.writeChain = this.writeChain
      .catch(() => {})
      .then(() => {
        try {
          mkdirSync(this.dir, { recursive: true });
          const temp = `${this.file}.${process.pid}.${Date.now()}.tmp`;
          writeFileSync(temp, snapshot, "utf8");
          renameSync(temp, this.file);
        } catch (error) {
          console.warn("multi-window: cannot persist shared state", error?.message ?? error);
          throw error;
        }
      });
    return this.writeChain;
  }

  settingsSnapshot() {
    return { ...this.data.settings };
  }

  async updateSettings(patch) {
    if (plainObject(patch) && typeof patch.rememberWorkspace === "boolean") {
      this.data.settings.rememberWorkspace = patch.rememberWorkspace;
      await this.persist();
    }
    return this.settingsSnapshot();
  }

  preferencesSnapshot() {
    return {
      revision: this.data.preferences.revision,
      entries: { ...this.data.preferences.entries },
      removed: [...this.data.preferences.removed],
      rules: this.preferenceRules(),
    };
  }

  /** Built-in rules (serialized for the browser) plus every registered owner's declaration. */
  preferenceRules() {
    const registrations = this.data.preferences.registrations.map((registration) => ({
      id: registration.id,
      keys: [...registration.keys],
      prefixes: [...registration.prefixes],
    }));
    const keys = [];
    const prefixes = [];
    for (const registration of registrations) {
      for (const key of registration.keys) if (!keys.includes(key)) keys.push(key);
      for (const prefix of registration.prefixes) if (!prefixes.includes(prefix)) prefixes.push(prefix);
    }
    return {
      builtin: SHARED_PREFERENCE_PATTERNS.map((pattern) => pattern.source),
      keys,
      prefixes,
      registrations,
    };
  }

  async updatePreferences(body) {
    const payload = plainObject(body);
    const set = plainObject(payload.set);
    const remove = Array.isArray(payload.remove) ? payload.remove : [];
    const base = plainObject(payload.base);
    const registrations = this.data.preferences.registrations;
    const conflicts = [];
    let changed = false;
    for (const [key, value] of Object.entries(set)) {
      if (!isSharedPreferenceKey(key, registrations) || typeof value !== "string" || value.length > MAX_PREFERENCE_VALUE_LENGTH) continue;
      if (Object.prototype.hasOwnProperty.call(base, key)) {
        const current = Object.prototype.hasOwnProperty.call(this.data.preferences.entries, key)
          ? this.data.preferences.entries[key] : null;
        const expected = typeof base[key] === "string" ? base[key] : null;
        // The writer's last-known Host value is stale and another value is in place:
        // report what this write is about to overwrite (still applied: last-write-wins).
        if (current !== expected && current !== value) conflicts.push({ key, current, incoming: value });
      }
      if (this.data.preferences.entries[key] !== value) {
        this.data.preferences.entries[key] = value;
        changed = true;
      }
      const tombIndex = this.data.preferences.removed.indexOf(key);
      if (tombIndex >= 0) {
        this.data.preferences.removed.splice(tombIndex, 1);
        changed = true;
      }
    }
    for (const key of remove) {
      if (!isSharedPreferenceKey(key, registrations)) continue;
      if (Object.prototype.hasOwnProperty.call(base, key)) {
        const current = Object.prototype.hasOwnProperty.call(this.data.preferences.entries, key)
          ? this.data.preferences.entries[key] : null;
        const expected = typeof base[key] === "string" ? base[key] : null;
        if (current !== null && current !== expected) conflicts.push({ key, current, incoming: null });
      }
      if (Object.prototype.hasOwnProperty.call(this.data.preferences.entries, key)) {
        delete this.data.preferences.entries[key];
        changed = true;
      }
      if (!this.data.preferences.removed.includes(key)) {
        this.data.preferences.removed.push(key);
        if (this.data.preferences.removed.length > 2000) this.data.preferences.removed.shift();
        changed = true;
      }
    }
    if (changed) {
      this.data.preferences.revision += 1;
      await this.persist();
    }
    return { ...this.preferencesSnapshot(), conflicts };
  }

  /**
   * Let another plugin declare its own preference keys. Declarations are
   * global to this profile (not per window), persisted in state.json and
   * shipped to every window with the next snapshot. Another owner's exact key
   * or overlapping prefix is rejected instead of silently sharing the key.
   */
  async registerPreferences(body) {
    const payload = plainObject(body);
    const id = typeof payload.id === "string" ? payload.id.trim() : "";
    if (!REGISTRATION_ID_PATTERN.test(id)) return { ok: false, error: "invalid registration id" };
    const rawKeys = Array.isArray(payload.keys) ? payload.keys : [];
    const rawPrefixes = Array.isArray(payload.prefixes) ? payload.prefixes : [];
    if (rawKeys.length === 0 && rawPrefixes.length === 0) return { ok: false, error: "keys or prefixes required" };
    if (rawKeys.length + rawPrefixes.length > MAX_KEYS_PER_REGISTRATION + MAX_PREFIXES_PER_REGISTRATION + 64) {
      return { ok: false, error: "too many keys or prefixes" };
    }
    const before = this.data.preferences.registrations;
    const others = before.filter((registration) => registration.id !== id);
    if (!before.some((registration) => registration.id === id) && others.length >= MAX_REGISTRATIONS) {
      return { ok: false, error: "registration limit reached" };
    }
    const rejected = [];
    const acceptedKeys = [];
    for (const raw of rawKeys) {
      if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_PREFERENCE_KEY_LENGTH || !REGISTERED_KEY_PATTERN.test(raw)) {
        rejected.push({ value: typeof raw === "string" ? raw.slice(0, 128) : String(raw).slice(0, 64), kind: "key", reason: "invalid" });
        continue;
      }
      if (acceptedKeys.includes(raw)) continue;
      if (acceptedKeys.length >= MAX_KEYS_PER_REGISTRATION) {
        rejected.push({ value: raw, kind: "key", reason: "limit" });
        continue;
      }
      const owner = others.find((registration) => overlapsRegistration(registration, raw, false));
      if (owner) {
        rejected.push({ value: raw, kind: "key", reason: "claimed", owner: owner.id });
        continue;
      }
      acceptedKeys.push(raw);
    }
    const acceptedPrefixes = [];
    for (const raw of rawPrefixes) {
      if (typeof raw !== "string" || raw.length < 4 || raw.length > 256 || !REGISTERED_KEY_PATTERN.test(raw) || !/[.:\-_/]$/u.test(raw)) {
        rejected.push({ value: typeof raw === "string" ? raw.slice(0, 128) : String(raw).slice(0, 64), kind: "prefix", reason: "invalid" });
        continue;
      }
      if (acceptedPrefixes.includes(raw)) continue;
      if (acceptedPrefixes.length >= MAX_PREFIXES_PER_REGISTRATION) {
        rejected.push({ value: raw, kind: "prefix", reason: "limit" });
        continue;
      }
      const owner = others.find((registration) => overlapsRegistration(registration, raw, true));
      if (owner) {
        rejected.push({ value: raw, kind: "prefix", reason: "claimed", owner: owner.id });
        continue;
      }
      acceptedPrefixes.push(raw);
    }
    const registration = { id, keys: acceptedKeys, prefixes: acceptedPrefixes };
    if (acceptedKeys.length === 0 && acceptedPrefixes.length === 0) {
      return { ok: true, registration, rejected, ...this.preferencesSnapshot() };
    }
    const next = before.some((entry) => entry.id === id)
      ? before.map((entry) => (entry.id === id ? registration : entry))
      : [...before, registration];
    if (JSON.stringify(next) === JSON.stringify(before)) {
      return { ok: true, registration, rejected, ...this.preferencesSnapshot() };
    }
    this.data.preferences.registrations = next;
    this.data.preferences.revision += 1;
    await this.persist();
    return { ok: true, registration, rejected, ...this.preferencesSnapshot() };
  }

  /** Revoke one owner's declaration. Built-in keys and other owners stay untouched. */
  async unregisterPreferences(id) {
    const target = typeof id === "string" ? id.trim() : "";
    if (!REGISTRATION_ID_PATTERN.test(target)) return { ok: false, error: "invalid registration id" };
    const before = this.data.preferences.registrations;
    const registrations = before.filter((registration) => registration.id !== target);
    if (registrations.length === before.length) return { ok: true, unregistered: false, ...this.preferencesSnapshot() };
    const entries = {};
    const dropped = [];
    for (const [key, value] of Object.entries(this.data.preferences.entries)) {
      if (isSharedPreferenceKey(key, registrations)) entries[key] = value;
      else dropped.push(key);
    }
    // Keys that lose their owner leave tombstones too, so every window removes
    // the stale local copy instead of keeping a value the Host no longer syncs.
    const tombstones = [];
    for (const key of [...this.data.preferences.removed, ...dropped]) {
      if (typeof key === "string" && !tombstones.includes(key)) tombstones.push(key);
    }
    const removed = tombstones.slice(-2000);
    this.data.preferences.registrations = registrations;
    this.data.preferences.entries = entries;
    this.data.preferences.removed = removed;
    this.data.preferences.revision += 1;
    await this.persist();
    return { ok: true, unregistered: true, ...this.preferencesSnapshot() };
  }

  /**
   * Open sidecar windows write one small geometry/target record each. Keeping
   * the records separate avoids a write conflict between processes, and a
   * normal window close removes its record so the manifest is the workspace at
   * the last exit rather than a history of every window ever opened.
   */
  listWindowRecords() {
    const dir = windowsDir(this.dir);
    let files = [];
    try {
      files = readdirSync(dir).filter((name) => name.endsWith(".json"));
    } catch {
      return [];
    }
    const records = [];
    for (const name of files) {
      try {
        const file = join(dir, name);
        const record = JSON.parse(readFileSync(file, "utf8"));
        if (record !== null && typeof record === "object" && typeof record.key === "string" && record.key !== "") {
          records.push({ ...record, file });
        }
      } catch {}
    }
    return records.sort((left, right) => (left.updatedAt ?? 0) - (right.updatedAt ?? 0));
  }

  removeWindowRecord(file) {
    try { unlinkSync(file); } catch {}
  }

  clearWindowRecords() {
    const dir = windowsDir(this.dir);
    let files = [];
    try { files = readdirSync(dir).filter((name) => name.endsWith(".json")); } catch { return; }
    for (const name of files) {
      try { unlinkSync(join(dir, name)); } catch {}
    }
  }
}

/** Read the shared preference map for a fresh sidecar window (pre-load seed). */
export function readPreferenceSnapshot(dir = stateDirFromEnv()) {
  try {
    const file = stateFile(dir);
    if (!existsSync(file)) return {};
    const state = normalizeState(JSON.parse(readFileSync(file, "utf8")));
    return state.preferences.entries;
  } catch {
    return {};
  }
}

/** Build a token-free descriptor suitable for the on-disk window manifest. */
export function windowRecord(windowKey, profileKey, url, bounds, maximized) {
  return {
    version: STATE_VERSION,
    key: windowKey,
    profileKey,
    target: {
      session: url.searchParams.get("session") ?? undefined,
      panel: url.searchParams.get("panel") ?? undefined,
      settings: url.searchParams.get("settings") ?? undefined,
      env: url.searchParams.get("env") ?? undefined,
      focus: url.searchParams.get("focus") ?? undefined,
    },
    bounds: bounds ?? undefined,
    maximized: maximized === true,
    pid: process.pid,
    updatedAt: Date.now(),
  };
}

export function writeWindowRecord(file, record) {
  try {
    mkdirSync(join(file, ".."), { recursive: true });
    writeJsonAtomic(file, record);
  } catch (error) {
    console.warn("multi-window: cannot write window record", error?.message ?? error);
  }
}

export function removeWindowRecord(file) {
  try { unlinkSync(file); } catch {}
}

// `writeJsonAtomic` is kept private to the module; export the helper used by
// callers that already own a directory is unnecessary.
