# Vue 3 前端重构设计文档

> 日期：2026-12-29
> 状态：设计已批准，待进入实施计划

## 1. 背景与目标

现有前端是根目录单文件 `index.html`（2409 行，内联 CSS + 原生 JS），由 `src/server/server.js:291-360` 的原生 `http` 服务静态托管。它实现了聊天、路线卡片、POI 卡片、会话侧边栏、定位、主题切换等完整功能，但存在三类历史问题：

1. **重复函数定义**：`initCurrentLocation`（`:1504` 与 `:2362`）、`updateSessionLocation`（`:1486` 与 `:2328`）、`window.onload`（`:1599` 与 `:2375`）均定义两次，后者覆盖前者，导致自动定位、`loadMostRecentSession`、`renderSessionList`、`initSidebarState` 等初始化逻辑失效。
2. **XSS 风险**：`formatMessage`（`:1358`）、`addRouteMessage`（`:1820`）、`addPoiMessage`（`:1951`）、`renderSessionItem`（`:1725`）用 `innerHTML` 直接拼接后端返回与用户输入文本。
3. **状态来源分散**：全局变量 `sessionId`/`isTyping`/`waitingFor`/`pendingOrigin`/`pendingDestination`（`:1004-1043`）、`sessionStorage` 会话列表与服务端 Redis 对话历史三处并存，靠 `setInterval(saveSession, 30000)`（`:1596`）全量同步。

**目标**：将前端迁移到 Vue 3 工程化架构，完整保留现有功能与 `/api/*` 契约，同时消除上述三类缺陷。后端业务逻辑、API 路径与返回字段、会话 Token 机制、Redis/LLM/Skills 全部保持不变。

## 2. 已确认决策

| 维度 | 选择 |
| :--- | :--- |
| 工程化 | Vite + Vue 3 SFC（单文件组件），构建产物 `web/dist` 由后端托管 |
| 改造范围 | 1:1 迁移 + 顺带修缺陷，不新增业务功能 |
| 状态管理 | Pinia 集中 store，按职责拆 `session` / `chat` / `ui` |
| 明确不采用 | Vue Router（单视图）、TypeScript、Nuxt/SSR |

## 3. 总体架构与工程结构

开发期 Vite dev server（`:5173`）通过 `/api` 代理指向后端 `:3001`；生产期 `vite build` 输出 `web/dist`，由 `server.js` 托管并保留现有路径穿越防护（`:302-321`）与 `blockedDirs`（`:313`）。

```text
travel-assistant/
├── server.js / src/...              # 后端不动，仅 staticRoot 改为 web/dist
├── package.json                     # 新增 dev:web / build:web 脚本
├── Dockerfile                       # 多阶段构建：build 阶段产出 web/dist
├── web/                             # 新增：Vite + Vue 3 项目根
│   ├── index.html                   # Vite 入口（#app）
│   ├── package.json                 # vue / pinia / vite / @vitejs/plugin-vue / vitest / @vue/test-utils
│   ├── vite.config.js               # server.proxy '/api' → localhost:3001
│   ├── public/404.html
│   └── src/
│       ├── main.js                  # createApp(App).use(createPinia()).mount('#app')
│       ├── App.vue                  # 布局骨架 + 主题类绑定 + onMounted 初始化
│       ├── api/client.js            # fetch 封装 + sessionId 自动同步
│       ├── stores/
│       │   ├── session.js
│       │   ├── chat.js
│       │   └── ui.js
│       ├── components/
│       │   ├── Sidebar.vue
│       │   ├── SessionList.vue
│       │   ├── ChatHeader.vue
│       │   ├── ChatMessages.vue
│       │   ├── TextMessage.vue
│       │   ├── RouteCard.vue
│       │   ├── TransferSteps.vue
│       │   ├── PoiCard.vue
│       │   ├── ChatInput.vue
│       │   ├── LocationBar.vue
│       │   └── ToastHost.vue
│       └── assets/theme.css         # 从 index.html:7-920 抽出的 CSS 变量与样式
```

## 4. Pinia Store 设计

每个 store 用 `defineStore('xxx', () => { ... })` setup 语法，状态来源唯一。

### 4.1 `session` store
- 状态：`sessionId`、`sessions`（本地会话列表缓存）、`currentLocation`、`currentLat`、`currentLng`。
- 动作：
  - `ensureSessionId(force = false)`：无 ID 时向 `POST /api/session` 申请，并发请求共用同一 Promise（迁移 `ensureSessionId` `:1008-1035`）；响应带 `sessionId` 时同步覆盖。
  - `createNewSession()` / `loadSession(id)` / `deleteSession(id)` / `renameSession(id, name)`：迁移 `:1559-1642, 1743-1755`。本地列表按 `lastActive` 分组为「今天 / 昨天 / 7天内」（`:1693-1715`），最多 10 条会话、每会话最多 50 条消息（`:1042-1043`）。
  - `updateLocation(location, lat, lng)`：调用 `POST /api/update-location`，迁移 `:2328-2338`。
- 持久化：`sessions` 与 `currentLocation` 用 `localStorage`/`sessionStorage` 保存 UI 缓存；对话上下文的权威来源始终是服务端 Redis 的 `dialogHistory`（`src/session/conversationSession.js`）。

### 4.2 `chat` store
- 状态：`messages[]`（每条 `{ id, type: 'text'|'route'|'poi'|'error', content, data, timestamp }`）、`isTyping`、`waitingFor`（`'origin'|'destination'|'both'|null`）、`pendingOrigin`、`pendingDestination`。
- 动作：
  - `sendMessage(rawText)`：先经 `handleWaitingState` 拼装（迁移 `:1268-1303`），追加用户消息、显示 typing，调用 `api/client`，按响应分支处理；无论成功失败都清除 typing 与等待态。
  - `sendSpecialMessage(cmd)`：迁移 `:1113-1170`，用于「路线规划」按钮发送 `__ROUTE_PLANNING__`（`:1040`）。
  - `handleNeedsUserInput(result)`：读取 `session_info` 更新等待态与 pending 字段（迁移 `:1173-1187`）。
  - 响应分发：`needs_user_input` → 更新等待态；`data.type === 'route'` → 追加 route 消息；`data.type === 'poi'` → 追加 poi 消息；否则追加 text 消息。
- 清理：`clearChat()` 清空消息、重置等待态、申请新会话、清除位置缓存（迁移 `:1406-1427`）。

### 4.3 `ui` store
- 状态：`theme`（`'light'|'dark'`）、`sidebarCollapsed`、`toasts[]`。
- 动作：`initTheme()` / `toggleTheme()`（迁移 `:2383-2406`，持久化 `localStorage.theme`）；`initSidebarState()` / `toggleSidebar()`（迁移 `:1783-1798`，持久化 `localStorage.sidebarCollapsed`）；`showToast(message, type)`（迁移 `:2062-2081`，3 秒自动移除）。

## 5. 组件拆分

| 组件 | 职责 | 对应现有代码 |
| :--- | :--- | :--- |
| `App.vue` | 整体布局、根元素 `:class="{ 'dark-mode': ui.theme === 'dark' }"`、`onMounted` 一次性初始化主题/侧边栏/会话/位置 | `:923-1001, 1599, 2375` |
| `Sidebar.vue` | 折叠按钮、开启新对话、内嵌 SessionList | `:923-938` |
| `SessionList.vue` | 分组渲染会话项、点击加载、重命名、删除 | `:1645-1780` |
| `ChatHeader.vue` | 标题与主题切换按钮 | `:941-949` |
| `ChatMessages.vue` | 消息列表自动滚动到底、欢迎语、typing 指示器，按 `msg.type` 分发子组件 | `:951-957, 1365-1403` |
| `TextMessage.vue` | 文本消息，用 `{{ }}` 插值 + 安全列表渲染（替代 `formatMessage` 的正则转 `<li>`） | `:1338-1362` |
| `RouteCard.vue` | 方案卡片：推荐徽章、时间/费用/距离、时间构成、途经地铁、折叠详细换乘、推荐理由、导航按钮、自然语言建议 | `:1801-1913` |
| `TransferSteps.vue` | 换乘步骤（metro/walk/bus/railway/train/plane/drive）与地铁线路配色、换乘指示 | `:2095-2220` |
| `PoiCard.vue` | POI 卡片：名称、距离、地址、电话、类型、导航/呼叫/收藏按钮 | `:1941-2012` |
| `ChatInput.vue` | textarea 自动增高、Enter 发送/Shift+Enter 换行、发送按钮、快捷按钮（data-action / data-template / data-text） | `:959-999, 1051-1100` |
| `LocationBar.vue` | 当前位置展示与编辑、`navigator.geolocation` 定位、逆地理编码 | `:961-966, 1430-1483, 2223-2270, 2341-2359` |
| `ToastHost.vue` | 全局 toast 渲染 | `:844-881` |

`api/client.js` 统一封装 `POST /api/chat`、`GET|POST /api/session`、`POST /api/update-location`、`POST /api/reverse-geocode`、`GET /api/ip-location`，每次响应自动把 `sessionId` 同步回 `session` store，替代分散在 `:1139, 1230` 的手动同步。

## 6. 数据流与 API 契约

```mermaid
sequenceDiagram
  participant U as 用户
  participant CI as ChatInput / chat store
  participant API as api/client + session store
  participant BE as server.js → MultiTurnTravelAssistant
  U->>CI: 输入消息
  CI->>CI: waitingFor 时拼装"从X到Y怎么走？"
  CI->>API: sendMessage()
  API->>API: ensureSessionId()（首次 POST /api/session）
  API->>BE: POST /api/chat {message, sessionId}
  BE-->>API: {answer, sessionId, needs_user_input?, session_info?, data?, responseTime?}
  API->>API: 同步 sessionId 到 session store
  alt needs_user_input
    CI->>CI: 更新 waitingFor / pendingOrigin / pendingDestination
  else data.type === 'route'
    CI->>CI: 追加 route 消息 → RouteCard
  else data.type === 'poi'
    CI->>CI: 追加 poi 消息 → PoiCard
  else 普通 answer
    CI->>CI: 追加 text 消息 → TextMessage
  end
```

前端只负责展示、等待态拼装与 UI 会话缓存，不重复实现起终点解析或路线推荐（保持 `:1268-1328` 的职责边界）。外部导航链接仍用 `encodeURIComponent` 拼接 `https://uri.amap.com/navigation?...`（`:2035, 2087`），呼叫用 `tel:`（`:2050`）。

后端需保持不变的接口（见 `src/server/server.js`）：`/api/ip-location`、`/api/plan-route`、`/api/process-input`、`/api/session`、`/api/update-location`、`/api/reverse-geocode`、`/api/chat`。

## 7. 缺陷修复对照

| 缺陷 | 现状证据 | 修复方式 |
| :--- | :--- | :--- |
| 重复函数定义与 `window.onload` 覆盖 | `initCurrentLocation` `:1504`/`:2362`；`updateSessionLocation` `:1486`/`:2328`；`window.onload` `:1599`/`:2375` | 每个动作在 store/composable 中唯一实现，初始化只在 `App.vue onMounted` 执行一次 |
| `innerHTML` 注入风险 | `formatMessage` `:1358`、`addRouteMessage` `:1820`、`addPoiMessage` `:1951`、`renderSessionItem` `:1725` | 模板 `{{ }}` 自动转义，`v-for`/`:class` 替代字符串拼接 |
| 状态双写不同步、定时全量保存 | `sessionStorage` + Redis 双份；`setInterval(saveSession, 30000)` `:1596` | Pinia 单一状态源 + `$subscribe` 持久化 UI 缓存，对话上下文以服务端为准 |
| 全局变量散落 | `:1004-1043` | 收敛进 3 个 store |

## 8. 实施顺序

1. 搭建 `web/` 脚手架、`vite.config.js`、`dev:web`/`build:web` 脚本，打通构建与 `/api` 代理；后端 `staticRoot` 切到 `web/dist`（保留安全防护），`Dockerfile` 增加多阶段构建。
2. 抽出 `assets/theme.css`，建立 3 个 Pinia store 与 `api/client.js`。
3. 迁移布局与静态组件（`App`/`Sidebar`/`SessionList`/`ChatHeader`/`ChatMessages`/`TextMessage`/`ToastHost`）。
4. 迁移卡片组件（`RouteCard`/`TransferSteps`/`PoiCard`）。
5. 迁移 `ChatInput` + `LocationBar`（等待态、定位、快捷按钮）。
6. 联调全部 `/api/*`，移除根 `index.html` 旧内联脚本，仅保留 Vite 产物。
7. 补 Vitest + `@vue/test-utils` 单测（等待态逻辑、`sessionId` 同步、文本转义），运行 `npm test` 与 `npm run lint` 验证。

## 9. 验收标准

- 所有现有功能可用：多轮对话、路线规划（含多方案/推荐/换乘步骤/导航）、POI 搜索（含导航/呼叫/收藏）、天气与出行建议、会话分组/重命名/删除、定位与位置编辑、主题切换、侧边栏折叠、快捷按钮。
- `/api/*` 路径与返回字段零变更；服务端签发并校验 `sessionId` 的机制不变。
- 前端无重复函数定义，无 `innerHTML` 拼接用户输入/后端文本。
- `npm run build:web` 成功；`npm test`、`npm run lint` 通过；启动服务后 `/` 正常返回 Vue 应用，旧接口冒烟（`/api/session` → `/api/chat`）通过。

## 10. 风险与回滚

- 迁移期间保留根目录旧 `index.html` 作为回退，直到第 6 步联调通过后再移除。
- 后端仅改动 `server.js` 的 `staticRoot` 一处常量与 `Dockerfile` 构建阶段，可用 `git diff` 单独核对与回滚，不影响业务代码与测试。
