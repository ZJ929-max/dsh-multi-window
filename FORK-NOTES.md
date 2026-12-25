# Fork 技术说明（相对上游）

本仓库是 [JohnshyCY/dsh-multi-window](https://github.com/JohnshyCY/dsh-multi-window) 的非官方修改版（fork）。上游代码以 MIT 发布，原始许可全文见 [LICENSE-MIT](./LICENSE-MIT)；本 fork 的修改与新增部分由 DeepSeek Harness（AI 编程代理）在 `ZJ929-max` 的指导下生成，按 MPL-2.0 发布，见 [LICENSE](./LICENSE) 与 [AI-DISCLOSURE.md](./AI-DISCLOSURE.md)。

代码起点是上游的 `0.1.0-rc4.2`；本 fork 的 `package.json` version 为 `0.1.0-rc4.5`。仅在 Windows 桌面 DSH `0.3.0-rc.4` 上开发与验证。

## 兼容性修改

- 上游 `lib/index.js` 调用 `connection.authenticatedUrl()`；DSH `0.3.0-rc.4` 的 `connection` 服务不再公开该方法。本 fork 改为消费宿主公开的 `webserver/entry-url` 事件来收集已认证入口 URL，然后追加 `#…&title=<标题>` 并启动独立窗口。
- rc.4 的认证跳转可能在客户端启动前丢弃 URL hash。`lib/window-preload.js`：窗口主进程把启动 URL 中已有的目标 id 与标题通过独立的 `additionalArguments` 交给隔离的 preload，再用 `contextBridge` 暴露给客户端；客户端优先读取该对象，保留 hash 兜底。只传目标 id 与标题，不传认证 token。
- 会话定位：目标会话没出现在首批 session list 时最多等待 45 秒；锚定成功前不会因用户第一次点窗口而停止纠正；首次成功后才接受 pointerdown/keydown 让位，保持 10 秒 / 总纠偏窗口 45 秒。
- `ensureRuntime()` 每次开窗都会重写运行时目录的 `main.js` / `window-preload.js`，避免插件升级后 sidecar 继续运行旧代码。

## 专注小窗与多窗口

- `GET /api/multi-window.open` 支持 `session` / `panel` / `settings` / `env` 四种目标之一，以及 `title`、`focus=0|1`。
- `focus=1`（默认）：普通专注窗保留官方外壳，不再整列隐藏所有边栏。`installFocusSidebarTier(ctx, t)` 等 `[data-shell-overlay]` 所属 frame 出现；若启动时侧栏展开则调用一次官方 `ctx.layout.toggleSidebar()` 得到官方 `data-sidebar-collapsed` 状态，然后由插件做两档紧凑视图：
  - **hidden（默认）**：`data-dsh-mw-focus-sidebar-tier="hidden"`，CSS 把已折叠的官方 frame 左列压成 0px（视觉同主窗口折叠隐藏），会话 L2 header 左侧留 52px 给开关；
  - **rail（专注窗的「展开态」）**：去掉 hidden CSS，露出官方 56px 折叠图标栏；
  - 左上角固定一个 36×36 的 `.dsh-mw-focus-sidebar-toggle` 开关（同官方图标按钮样式，`aria-label` 在「打开侧边栏 / 收起侧边栏」间切换）；档位存在时隐藏原生 `[data-sidebar-toggle]`，改由该开关在 hidden / rail 间切换；
  - 若用官方快捷键/官方控件把官方侧栏展开到完整 280px，`MutationObserver` 会把 tier 置为 `external`、移除样式并隐藏自建开关，交还官方控件；再次收起官方侧栏会回到 hidden 默认态。
  右侧栏不再强制隐藏，默认保持官方关闭态。会话页仍保留会话标题条，设置分区仍由 `settings.section.view` 渲染。
- `focus=0`：原来的完整 DSH 界面多窗口；窗口 profile 与 running key 按模式分开，可与专注窗并存。
- 会话标题栏 utilities slot（`conversation.session.header.utilities`）与全局面板右上角（DOM 按钮）各有一个「多窗口」按钮，走 `focus=0`。
- 标题栏不提供专注按钮；专注入口如下。

## 专注入口

- 右键「在专注小窗中打开」（`focus=1`）：
  - 会话行：通过 DSH 自带 `contextMenus` 的 `session` target 注册；
  - 会话标题栏 `…` 菜单：`sessionHeader` target；
  - 侧栏面板、More 菜单中的面板项、设置分区、设置菜单项：通过 document 捕获阶段 contextmenu 监听识别，再调用 `ctx.contextMenus.open({kind:'multiWindowNav', …})` 复用同一个自带菜单界面。
- 会话行悬浮快捷按钮：通过 DSH 原生子槽 `sidebar.workspaces.session.row.action` 注册 `multi-window.focus-action`（order 300，排在 `…` / archive(100) / pin(200) 后面）。Tooltip 与 aria-label 为「在专注小窗中打开」，图标使用 `IconWindowOutlineRegular`，点击打开该会话的专注窗。
- 侧栏全局面板行悬浮按钮：`installPanelHoverActions` 扫描 `sidebar.panellist` 标签匹配的 `nav button`，向其 `.panelEntry` 插入 `.dsh-mw-panel-focus-action`（内联窗口 SVG、原生 `title`「在专注小窗中打开」）。
  - 无 unpin 按钮的行（固定项如「插件」）：按钮在最右 28px 位，行右内边距 38px；
  - 有 unpin 按钮的行：按钮在 unpin 左侧，行右内边距 66px；
  - 侧栏收起为 rail 时由 `ResizeObserver` 打上 `data-dsh-mw-panel-rail` 并隐藏按钮；
  - 「更多」菜单里的面板行：菜单由 `sidebar.panellist.actions` 渲染到 portal，`installPanelHoverActions` 按 `sidebar.panellist` 的 label→id 映射找到 `button[role="menuitem"]` 的 `.sidebarEntry` 行，在原生固定按钮左侧追加 `.dsh-mw-more-focus-action`（同样 22×22、默认透明、行悬停/键盘聚焦时显现，行右内边距 56px、按钮 `right:30px`）。点击先通过原生菜单触发器收起菜单，再 `openFocus({kind:'panel', id})`。只匹配面板项，「浏览更多插件 / 创建你的插件」动作不匹配。

## 独立环境小窗（L3）

- 会话面板「环境」由 `@deepseek-ai/dsh-client-ui-session-panel` 渲染，是 Chat 视图内的会话级 aside（`<aside id="dsh-session-panel-<sessionId>" data-session-panel="docked">`），不是全局面板，也没有路由 id。它仅在 `[data-session-panel-probe]` 报告有停靠空间、且该专注窗 profile 内 `dsh.sessionPanel.pinned` 为真时挂载。
- `GET /api/multi-window.open?env=<sessionId>` 新增 `env` 目标：host 始终按专注模式处理，窗口键 `env:<sessionId>`、profile 键 `env:<sessionId>`（与 `focus:` 和完整多窗口分开）；hash 写成 `dsh-window=<sessionId>&dsh-env=1&dsh-focus=1&title=…`。`window-main.js` 为 `dsh-env` 窗口使用 392×760、最小 320×320，并走独立的 `env:` 错位种子；仍是普通顶层 BrowserWindow，无父窗口、不置顶。
- `window-preload.js` 把 `env` 布尔值并入 `dshMultiWindowAnchor`，并在 html 上打 `data-dsh-multi-window-env`；客户端 `readAnchor()` 读取 preload 或 hash 的 `dsh-env`。
- 客户端 `installEnvWindow(anchor)`：
  1. 用 `data-dsh-multi-window-env` 对应的 CSS 把 `[data-session-panel-probe]` 固定为 1×1（仍可被 ResizeObserver 看到），让面板在窄窗口里也判定为可停靠；若该独立 profile 曾存过 `pinned=false`，仅在目标会话显示时点一次原生 `[data-session-panel-toggle]` 重新打开。
  2. 找到目标 `dsh-session-panel-<sessionId>` 后，沿其祖先链向上（到 body 之前）隐藏除面板路径、`[data-shell-overlay]`、探针之外的所有兄弟节点（`data-dsh-mw-env-hidden`）。菜单元/提示/对话框位于 overlay 或 body portal，保留不动。
  3. CSS 把 `[data-session-panel]` 固定铺满窗口（`position:fixed; inset:0; width:100vw; height:100vh; overflow-y:auto`），隐藏右下实验性诊断按钮。
  4. 环境窗仍是 panel-only：`installPanelOnlyFocusShell`（原 `installFocusShell` 改名并收窄用途）继续隐藏除中央面板与 overlay 外的所有 frame 子节点；普通专注窗不再走这条隐藏路径。`followAnchor` 负责选中目标会话。环境窗不注入 L2 工具条，也不装面板/会话行入口按钮。
- 入口：
  - 对话专注窗标题条：`installConversationL2` 注入的「环境」按钮（`data-running` 来自原生 `[data-session-panel-toggle][data-running]`，显示小圆点），点击 `openEnv(sessionId, title)` → `env` 目标。
  - 任意窗口的环境面板空白/标题区右键：window 冒泡阶段 contextmenu 监听；若事件未被原生处理（`defaultPrevented=false`）且在 `[data-session-panel]` 内，调用 `ctx.contextMenus.open({kind:'multiWindowEnv', value:{sessionId,displayTitle}})` → 注册的 `multi-window.env` 菜单项「在独立小窗中打开环境」。面板行自己的原生右键菜单优先，不覆盖。
  - 专注窗 `⋯` 菜单中也有「在独立小窗中打开环境」。

## 对话专注窗 L2 精简

- `installConversationL2(ctx, t, anchor, openFocus, openEnv)` 仅在 `anchor.focus && !anchor.env && anchor.session !== ""` 时安装，只作用于目标会话已显示的专注窗。
- 关闭停靠环境：找到原生 `[data-session-panel-toggle]`，若 `aria-expanded="true"` 就点一次；这只改该专注窗独立 profile（`focus:session-…`）的停靠偏好，**不写主窗口/完整多窗口的 profile**。清理时若曾由本插件关闭则点回去，方便热重载/停用回退。
- 头部收起：CSS 在 `data-dsh-multi-window-conversation-l2` 下隐藏 `[data-slot="conversation.session.header.actions"]`、`[data-slot="conversation.session.header.utilities"]`；DOM 标记 `[data-context-menu-trigger]`、`[data-sidebar-right-expand]`、`viewsMore` 与对话标签栏的共同父级。原按钮仍挂载，供 `⋯` 菜单调用原生 `.click()`。
- 注入工具条 `header > .dsh-mw-l2-bar`：「环境」按钮、`⋯` 按钮（`aria-haspopup=menu`、`aria-expanded`）。菜单 `.dsh-mw-l2-menu` 动态构建：
  - 视图：对话 / 轨迹 / 统计（显示当前活跃项 ✓，点击对应原生 tab 按钮）；
  - 工具：撤销 / 重做 / 创建快照 / 快照管理…（初始按原生 disabled 状态；点击 `[data-undo-header]` 内对应按钮）、切换模式…（点 `[data-slot=…actions]` 内带 title 的非 button 模式标签）；
  - 窗口：在独立小窗中打开环境、在完整多窗口中打开（`openFocus(..., {full:true})`）、会话操作…（用 `ctx.contextMenus.open({kind:'session', value:{sessionId, displayTitle}})` 打开 DSH 原生会话菜单）。
  - 点击外部或 Esc 关闭；按钮/菜单用 DSH 主题变量适配明暗。
- 底部诊断：标记 `[data-composer-dock]`、`[data-composer-stat]` 为隐藏（tok/s、缓存命中、上下文百分比等一起收掉）；隐藏 `button[aria-label*="NodeJS"]` / `Host CPU` 的实验性诊断浮标（20 徽标）。
- 原生菜单栏：`window-main.js` 为所有 `dsh-focus=1` 窗口传 `autoHideMenuBar: true`，在建窗后调用 `setAutoHideMenuBar(true)` + `setMenuBarVisibility(false)`；按 Alt 可临时显示。完整多窗口保持原样。
- 观察到的 DOM 版本：DSH `0.3.0-rc.4` 的 `[data-conversation-session]`、`header[data-window-drag]`、`data-session-panel-toggle`、`data-composer-dock` 等；升级后需重新核对。

## 记住多窗口工作台

- 在原生 slot `settings.general.group.interaction.item` 以 `multi-window.remember-workspace`（order 30）注册 React 设置行：标题「记住多窗口工作台」，说明「退出后保留已打开的专注小窗、环境小窗及其位置和大小，下次启动时自动恢复。」，使用官方 36×20 胶囊开关的样式、`role="switch"` / `aria-checked` / `aria-label`、禁用态和焦点环；不加自己的设置页。
- Host 新增 `GET/POST /api/multi-window.settings`，状态写入 `~/.dsh/multi-window/state.json`（可用 `DSH_MULTI_WINDOW_STATE_DIR` 覆盖，测试用）。默认 `rememberWorkspace: true`。
- `lib/state.js` 是 Host 所有的共享状态：设置、偏好表（带单调递增 revision 与删除 tombstone）及 `windows/` 下的逐窗口记录。每个侧窗由 `window-main.js` 写自己的记录（token 不进记录，只存 target/title/bounds/maximized/pid/hostPid），正常关闭时删除该记录；Host 退出时 sidecar 通过轮询 `hostPid` 发现父 Host 已不存在，置 `quitting=true` 后退出，保留最后 bounds 快照。
- Host 启动后 `restoreWorkspace()` 等 `webServer` 就绪再读取 `windows/*.json`：同一次 Hot Reload 中 `hostPid === process.pid` 且 pid 存活的窗口直接跳过；上一 Host 留下的存活 sidecar 等它自行退出（最多约 8 秒后兜底终止）；然后按原 target/focus 模式重新解析当前 Host 的新认证 URL 并开窗，把保存的 bounds/maximized 通过 `DSH_MW_WINDOW_META` 传回 `window-main.js`。`restoreBounds()` 会校验数值与显示器工作区，显示器拔掉/缩放后把窗口夹回可见区域。
- 开关在 Host 启动时为关闭：`restoreWorkspace()` 清掉旧记录并直接返回；因此关闭后不会在下次启动恢复，也不会在之后再打开开关时复活很久以前的快照。

## 跨窗口前端偏好同步

- 根因：每个侧窗用独立 `--user-data-dir`，主桌面窗是 `dsh-app://app` 自定义来源，Chromium localStorage 天然按 profile/origin 隔离；插件没有开启额外隔离选项。内核 API、会话、设置文档由同一 Host 提供，所以内核相关状态一致，而 DrawAI 的 `dsh-drawai.prefs` 等纯浏览器偏好各存各的。
- Host 侧（`lib/state.js`、`lib/index.js`）：
  - `GET/POST /api/multi-window.preferences`；`state.json`（`version: 2`）的 `preferences.entries` 保存 `key -> string`，`revision` 每次有效变更或规则变更 +1，`removed` 保存最近 2000 个被显式删除的 key（tombstone）。同一 key 再次 set 会清掉 tombstone。
  - **内置白名单只存在 Host 一份**（`SHARED_PREFERENCE_PATTERNS`），随每个快照的 `rules.builtin`（正则源）下发；客户端不再保留副本，而是动态编译 Host 规则 + 第三方注册的 `keys` / `prefixes`。
  - 新增 `POST /api/multi-window.preferences.register`：第三方插件以 `{ id, keys?, prefixes? }` 声明偏好键，或 `{ unregister: true, id }` 撤销。声明持久化在 `preferences.registrations`，并随快照广播；键/前缀按所有者先到先得，重叠声明返回 `rejected[].reason = "claimed"` 与 `owner`。内置白名单不受影响。
  - `updatePreferences` 接受可选 `base`（写入方上次同步到的 Host 值）：若当前存储值既不是 `base` 也不是新值，说明另一窗口在期间改过同一键，Host 仍按后写者胜应用本次写入，但在响应 `conflicts: [{ key, current, incoming }]` 报告被覆盖的值。
- 客户端 `installSharedPreferences()` 在所有窗口安装：
  1. 启动时 GET 快照（含 `rules`），把 Host 值写入本地原始 localStorage（绕过自己的 patch）；新侧窗的 `window-preload.js` 在页面脚本执行前通过 `ipcRenderer.sendSync('dsh-mw:prefs:snapshot')` 拿到 `window-main.js` 读出的 `{ entries, removed, revision }`，**先应用 tombstone 删除旧键，再写入 entries**（兼容旧版纯 map 返回值），减少页面最早读到的已删除旧值。
  2. 包装 `Storage.prototype.setItem/removeItem/clear`，只拦截允许的 key，去抖 30–50ms POST 到 Host；在规则到达前的启动期写入先记录，规则到达后按真实规则补入队列。Host 回包更新 revision；其他窗口每 1.5 秒轮询并在 revision 增大时应用差异（隐藏/最小化窗口也轮询）。删除会同步到其他窗口；tombstone 防止旧窗口启动时把已删除的值重新种回去。
  3. 属性赋值 / `delete localStorage.foo` 不经过上述方法：每轮轮询（约 1.5 秒）与 `focus` 时先对比「已允许键的本地值」与「Host 已知值」，发现差异（含本地直接删除）补入队列上传。
  4. 首次启用时主窗口优先上传本地已有值，侧窗等 1.5 秒后再补种 Host 缺失的允许键值；第三方注册新规则后也会把本地已有、Host 缺失的键值补种过去（respect tombstone）。
  5. 写入队列在 Host 确认前不会丢弃；请求失败 1 秒后重试；被 Host 拒绝的键记入 `diagnostics().lastError` 并停止重试，避免死循环。
- **第三方开发者 API**：`window.dshMultiWindow.prefs = { apiVersion: 1, register, unregister, onChange, diagnostics }`；安装完成派发 `dsh-multi-window:ready`，变化/冲突另有 DOM 事件 `dsh-multi-window:preference`。`onChange` 的 `change` 事件带 `{ key, value, previous, source: "hydrate" | "remote", at }`（`hydrate` 即使 preload 已写入同值也会发一次，方便挂载期缓存的面板刷新）；`conflict` 事件带 `{ key, local, remote, pending: "set" | "remove", resolution: "local-overwrote" }`。完整 API、限制与接入样例见 [DEV-ADAPTER.md](./DEV-ADAPTER.md)。
- 权限与范围：只搬运字符串偏好（单键 ≤2,000,000 字符），只覆盖 `localStorage`；不复制整份 localStorage，不自动合并冲突（last-write-wins + `conflict` 提示，合并由调用方自行决定并写回）。
- 明确**不**共享：会话草稿、终端绑定、面板停靠/固定状态、窗口宽度、`drawai.center.v1.*` 最近记录等窗口内临时/历史状态；第三方插件只应注册用户可见的纯偏好键。`dsh-tweakeroo:*` 已有它自己的 Host 同步，不重复接管。
- 已打开且只在挂载时读取一次 `localStorage` 的面板若没有订阅 `onChange`，仍可能需要重新打开/刷新面板；`localStorage` 本身和其他窗口的值会同步，订阅了 `onChange` 的面板可立即刷新自己的内存 store。

## 没有改动

- 未修改 DSH 安装文件；未增加远程访问或置顶控制。
- 未改上游的 Windows sidecar 设计、窗口错开、主题跟随、外链交给系统浏览器等既有行为。
- 未改 DSH 官方设置源码；新设置项通过公开的 `settings.general.group.interaction.item` slot 增量注册。未把整份 localStorage 跨窗口复制，也未改变会话面板停靠的独立性。

升级 DSH 或上游版本时请先比较差异，不要直接覆盖本仓库的 `lib/`。
