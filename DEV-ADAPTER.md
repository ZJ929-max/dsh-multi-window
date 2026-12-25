# 第三方插件适配指南：跨窗口前端偏好同步

适用：`dsh-multi-window` `0.1.0-rc4.6+`、Windows 桌面 DSH `0.3.0-rc.4`。偏好同步桥的 API 版本为 `1`（`window.dshMultiWindow.prefs.apiVersion`）。

## 为什么需要显式注册

每个侧窗都有自己的 Chromium profile，主窗口又使用 `dsh-app://app` 来源，所以 `localStorage` 天然按窗口隔离。桥只搬运**纯用户偏好**，不会复制整份 `localStorage`，也不会同步会话草稿、面板停靠/固定状态、窗口宽度等窗口内临时状态。

哪些键允许通过由 Host 决定，规则随快照下发给每个窗口：

- **内置白名单**：DSH 与少数已适配插件的键（源码唯一来源是 `lib/state.js` 的 `SHARED_PREFERENCE_PATTERNS`，客户端不再保留副本）；
- **第三方注册**：通过下文的 `register()` 声明自己的精确键或前缀。

因此：**没有注册、也不匹配内置规则的键不会同步**。如果你的插件已经把偏好写进 `dsh-<插件名>.prefs` 之外的自定义键，请自己注册；如需采纳新键，直接加在插件的适配代码里即可，无需修改 `dsh-multi-window` 的白名单。

## 快速接入（浏览器端插件）

在客户端插件代码中加一次注册与订阅即可。推荐把适配放在插件自己的 `apply(ctx)` 里，并用 `ctx.effect` 接管清理：

```js
function adaptMultiWindowPrefs() {
  const prefs = window.dshMultiWindow?.prefs;
  if (!prefs) return () => {};

  // 1) 声明偏好键（全局声明，持久化在 Host 的 state.json）
  const registration = prefs.register({
    id: "dsh-my-plugin",                     // 唯一所有者标识，建议用包名
    keys: ["dsh-my-plugin.prefs"],           // 精确键（可选）
    prefixes: ["dsh-my-plugin."],            // 前缀（可选），必须以 . : - _ / 结尾
  });

  registration.ready.then((result) => {
    if (!result.ok) {
      console.warn("multi-window prefs registration failed:", result.error);
      return;
    }
    if (result.rejected.length > 0) {
      console.warn("some keys were rejected:", result.rejected);
    }
  });

  // 2) 订阅变化：远端值已写入本地 localStorage，这里刷新自己的 store / React state
  const off = prefs.onChange((event) => {
    if (event.type === "conflict") {
      // 本次本地写入覆盖了另一窗口的值（Host 默认仍是后写者胜，不会自动合并）
      console.warn("preference conflict:", event.key, event.remote, "->", event.local);
      return;
    }
    if (event.key !== "dsh-my-plugin.prefs") return;
    if (event.value === null) {
      // 偏好被另一窗口删除
      myStore.resetToDefaults();
    } else {
      myStore.loadFrom(event.value);
    }
  });

  return () => {
    off();
    registration.dispose();   // 只撤销本窗口的句柄；Host 上的全局声明保留
  };
}

// 3) 处理加载顺序：API 可能比你的插件更晚安装
if (window.dshMultiWindow?.prefs) {
  adaptMultiWindowPrefs();
} else {
  window.addEventListener("dsh-multi-window:ready", adaptMultiWindowPrefs, { once: true });
}
```

> 已经注册过的键，本窗口之后调用 `localStorage.setItem / removeItem / clear` 的写入都会被桥接；**注册之前**本地已有的值，在注册成功后会补种到 Host（若 Host 没有该键且未被删除）。因此升级已有插件时，用户已有的本地偏好不会丢。

## API：`window.dshMultiWindow.prefs`

`dsh-multi-window` 客户端插件完成安装时把该对象挂到 `window.dshMultiWindow.prefs` 并派发 `dsh-multi-window:ready`（`event.detail = { apiVersion }`）。

### `register(definition) → handle`

```ts
register({
  id: string,            // 必填，所有者标识：/^@?[A-Za-z0-9][A-Za-z0-9._@:/-]{0,127}$/
  keys?: string[],       // 精确键，每个 ≤512 字符，匹配 /^[A-Za-z0-9][A-Za-z0-9_.:@/-]*$/
  prefixes?: string[],   // 前缀，长度 4..256，必须以 . : - _ / 结尾，字符集同上
}): {
  id: string;
  keys: string[];
  prefixes: string[];
  ready: Promise<RegistrationResult>;   // 等 Host 确认
  dispose(): void;                       // 仅撤销本窗口句柄，不删 Host 上的全局声明
}
```

`RegistrationResult`：

```ts
{ ok: true, id, keys: string[], prefixes: string[], rejected: Array<{
    value: string;
    kind: "key" | "prefix";
    reason: "invalid" | "limit" | "claimed";
    owner?: string;       // reason === "claimed" 时为占用该键/前缀的所有者 id
  }>
} | { ok: false, error: string }
```

约束与规则：

- 每个所有者最多 `64` 个精确键、`32` 个前缀；每个 profile 最多 `100` 个所有者；超限或格式错误进入 `rejected`。
- **所有权先到先得**：已被其他所有者声明的键、或与之重叠的前缀会被拒绝（`reason: "claimed"`，带 `owner`），不会静默共用。同一个 `id` 重复注册是幂等的；新的声明会替换该 `id` 之前的值。
- 内置白名单里的键无需注册也会同步；注册内置键不会冲突。
- 所有声明全局持久化在 `~/.dsh/multi-window/state.json` 的 `preferences.registrations`；插件重装/卸载后可用 `unregister(id)` 主动撤销。

### `unregister(id) → Promise<{ ok, id?, unregistered?, error? }>`

撤销某个所有者的全部声明。该所有者独占的已同步条目会从 Host 状态移除并留下删除标记（内置键与其他所有者的数据不受影响）；各窗口（包括调用方本窗口）下次同步时会清掉这些键的本地旧副本并收到 `value: null` 的 `change`，之后不再同步。若以后重新注册同一批键，需要重新写入值（旧值不会复活）。

### `onChange(listener) → unsubscribe`

监听本窗口的偏好事件，返回取消订阅函数。事件对象：

```ts
// 远端值已经写入本窗口 localStorage
{ type: "change", key, value: string | null, previous: string | null,
  source: "hydrate" | "remote", at: number }

// 你的写入覆盖了别的窗口在你会话期间写入的值
{ type: "conflict", key, local: string | null, remote: string | null,
  pending: "set" | "remove", resolution: "local-overwrote", at: number }
```

- `source: "hydrate"`：窗口启动后的首次快照。即使 preload 已经把相同的值写进 `localStorage`，也会为快照中的每个键发一次，方便挂载时缓存过旧值的面板刷新。
- `source: "remote"`：其他窗口经 Host 带来的变化，或 Host 确认的删除（`value: null`）。
- 本窗口自己通过 `localStorage.setItem / removeItem` 的正常写入**不会**触发本窗口的 `change` 事件（与浏览器原生 `storage` 事件不在本窗口触发的语义一致）；其它窗口会收到 `remote`。
- 同一事件也会以 DOM `CustomEvent` 形式派发到 `window`：事件名 `dsh-multi-window:preference`，`event.detail` 即上述对象。
- 监听器抛出的异常会被各自捕获，不会中断桥或其他监听器。

### 冲突策略

Host 为每个键保留最后写入的值（last-write-wins），不自动合并字符串。客户端写入时会带上自己上次同步到的 Host 值作为 `base`；如果 Host 当前值既不是 `base` 也不是新值，说明另一个窗口在此期间改过同一个键，Host 仍应用本次写入，同时在响应里报告被覆盖的值，客户端派发 `conflict` 事件：

- `local`：本次写入的值（`pending: "remove"` 时为 `null`）；
- `remote`：被本次写入覆盖掉的值（对方删除时为 `null`）；
- `pending: "set" | "remove"`：本次是写入还是删除；
- `resolution: "local-overwrote"`：默认结果，调用方若需要合并，可据此再写回合并后的值。

没有并发改写时不会产生冲突事件。若你只需要普通开关/主题之类的偏好，可以忽略 `conflict`，last-write-wins 已经生效。

### `diagnostics() → object`

给开发者自查同步状态（可在 DevTools 控制台执行 `window.dshMultiWindow.prefs.diagnostics()`）：

```ts
{
  apiVersion: 1,
  hydrated: boolean,              // 是否已拿到首个快照
  revision: number,               // 本窗口已知的 Host 偏好版本
  rules: null | {
    builtinCount: number,         // 内置规则条数
    keys: string[],               // 所有已注册精确键
    prefixes: string[],
    registrations: Array<{ id, keys, prefixes }>,
  },
  syncedKeys: string[],           // 最近快照里存在的键
  pendingSets: string[],          // 待上传的写入
  pendingRemoves: string[],
  conflicts: { count: number, recent: ConflictEvent[] },   // 最近 50 条，展示最近 10 条
  listeners: number,
  lastSyncAt: number | null,
  lastPollAt: number | null,
  lastError: string | null,
  lastErrorAt: number | null,
}
```

排查思路：键没同步 → 先看 `diagnostics().rules.keys / prefixes` 是否包含它；再看 `pendingSets / lastError`；值已写入 `localStorage` 但面板没变 → 检查 `onChange` 是否刷新了内存中的 store。

## 写入方式与限制

- **支持的值**：字符串，单键 ≤ `2,000,000` 字符；只同步 `localStorage`。对象请自行 `JSON.stringify`。
- **写入方式**：
  - `localStorage.setItem / removeItem / clear` 会被立即捕获并在 30–50ms 内去抖上传；
  - `localStorage.foo = "..."` / `delete localStorage.foo` 等属性写入不会被方法拦截，但桥每个轮询周期（约 1.5 秒）会比对已注册键的本地值与 Host 已知值，发现差异后补传（包括直接 `delete`）。需要最快生效时请用 `setItem`。
- **启动顺序**：主窗口优先上传本地已有值；侧窗在首个快照后稍等 1.5 秒再补种 Host 缺失的值，避免旧副本先入为主。返回值只接受字符串；被 Host 拒绝的写入会记录在 `diagnostics().lastError` 并停止重试。
- **删除与墓碑**：显式删除会留下 tombstone（最多保留 2000 个），阻止旧窗口/旧 profile 把已删除的值重新种回来；重新写入同一键会清掉墓碑。侧窗 preload 在页面脚本运行前先删掉快照中 `removed` 列出的键，再写入当前 `entries`，减少启动瞬间读到旧值的机会。
- **不要注册**：会话草稿、临时表单、面板停靠/固定状态、窗口尺寸/位置、最近记录列表、令牌/凭据或任何敏感内容。桥没有加密或访问控制，所有本地插件共享同一来源。

## 非 localStorage 存储的插件怎么适配

当前版本不提供自定义存储适配器；使用 IndexedDB、自带 store 或服务端偏好的插件可以把偏好镜像到一个小 JSON 键上自适配：

1. 注册一个专属键，如 `keys: ["dsh-my-plugin.prefs"]`；
2. 你的 store 加载时，优先读取 `localStorage.getItem("dsh-my-plugin.prefs")`；
3. `onChange` 收到该键的 `remote` / `hydrate` 变化时把新 JSON 应用回你的 store；
4. 你的 store 保存时，把需要跨窗口的纯偏好序列化写回 `localStorage.setItem("dsh-my-plugin.prefs", json)` —— 桥会负责其余传输。

不要把整库数据或频繁变动的大对象塞进偏好键；只镜像用户可见、低频变化的设置。

## Host HTTP 接口（供调试或非浏览器适配器）

均与 DSH Host 同源、沿用现有鉴权：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/multi-window.preferences` | 返回 `{ ok, revision, entries, removed, rules }`；`rules = { builtin: string[], keys, prefixes, registrations }` |
| `POST` | `/api/multi-window.preferences` | 体 `{ set?: Record<string,string>, remove?: string[], base?: Record<string,string|null> }`；返回新快照，`updatePreferences` 的响应额外带 `conflicts: [{ key, current, incoming }]`；不在允许规则内的键被忽略 |
| `POST` | `/api/multi-window.preferences.register` | 体 `{ id, keys?, prefixes? }` 声明；或 `{ unregister: true, id }` 撤销。返回注册结果/快照 |

`rules.builtin` 是正则源字符串数组（按 `u` 标志编译），由 Host 的 `lib/state.js` 生成。`state.json` 的 `version` 已升到 `2`；旧版 `1` 的状态文件可直接读取并在下次写入时升级。

## 升级 DSH 时

桥会注入 `window.dshMultiWindow.prefs` 并包装 `Storage.prototype`，同时依赖 Host 的 `connection.fetch.register` 路由与 `state.json`。DSH 大版本升级后若同步失效，先查看 `diagnostics()` 的 `lastError / rules / hydrated`，再对照 `lib/state.js`、`lib/client.js` 与 `lib/index.js` 的三处协议是否仍一致。
