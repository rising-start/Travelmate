# 旅行助手遗留问题清理 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 清理旅行助手仓库剩余 4 类遗留问题——修复 `RouteSkill` 的 4 个失败测试、治理 `geocode` 的请求风暴、删除死代码并统一 LLM 输出 schema、收敛路线规划的重复实现。

**Architecture:** 以「先锁行为、再动刀」为原则：每个任务先写一个能复现现状（或锁定当前行为）的测试，再做最小改动使测试变绿。死代码直接删除而不是保留兼容层；跨模块的重构（路线规划收敛）用行为快照测试保护，分小步替换，每步一个 commit 便于回滚。

**Tech Stack:** Node.js（原生 `http` 服务 + CommonJS）、Jest（`testEnvironment: node`，`testMatch: ['**/test/**/*.test.js']`，覆盖率阈值 50%）、ESLint + Prettier（单引号、无尾逗号、LF 换行）、高德地图 REST API、Redis（node-redis）。

## Global Constraints

- 代码风格必须与仓库一致：单引号、对象/数组**无尾逗号**、LF 换行、箭头函数单参数不写括号（`.prettierrc.js` / `.eslintrc` 已配置，提交前跑 `npx eslint <files>`）。
- 注释与日志使用中文；新增常量放文件顶部并注明原因。
- 不得改变对外 HTTP 接口的路径与返回字段（`/api/chat`、`/api/plan-route`、`/api/session`、`/api/update-location`、`/api/reverse-geocode`、`/api/ip-location`、`/api/process-input`）。
- 每个任务一个 commit；commit message 用 `fix:` / `refactor:` / `test:` 前缀。
- 禁止新增依赖。
- 部分测试（`test/main.test.js`、`test/core/multiTurnTravelAssistant.test.js`）依赖真实 LLM/地图 API，本地无网络时会失败，属于已知情况，不算本任务回归；判断回归时与 HEAD 基线对比。

---

### Task 1: 修复 RouteSkill 的 4 个失败测试

**Files:**
- Modify: `test/skills/RouteSkill.test.js:220-292`
- Reference: `src/skills/RouteSkill.js:340`（`execute`）、`src/skills/RouteSkill.js:492`（catch）

**背景：** 这 4 个失败在改动前就存在（`git stash` 跑 HEAD 基线同样是 4 failed / 23 passed）。原因是测试里的 mock session 方法不全：`RouteSkill.execute` 会调用 11 个 session 方法，缺任何一个都会抛 TypeError，被 `RouteSkill.js:492` 的 catch 转成「抱歉，处理您的请求时出现了问题，请稍后重试。」，断言因此失败。生产环境传入的是真实 `ConversationSession`，方法齐全，所以这是测试问题而非实现缺陷——修测试，不给实现加防御（`session` 类型由调用方保证）。

`execute` 用到的完整方法清单：`getLastDestination`、`clearPendingRouteInfo`、`getPendingRouteInfo`、`getLastOrigin`、`getCurrentLocation`、`getLastSearchedLocation`、`getLastMentionedLocation`、`setPendingRouteInfo`、`updateLastOrigin`、`updateLastDestination`、`addToLocationHistory`。

**Interfaces:**
- Consumes: 无（本任务独立）
- Produces: `createMockSession()` 工厂，Task 5 的快照测试可复用

- [ ] **Step 1: 确认基线失败**

Run: `npx jest test/skills/RouteSkill.test.js 2>&1 | tail -20`
Expected: `Tests: 4 failed, 23 passed, 27 total`，失败用例为 `should handle continue route`、`should handle pending route info`、`should handle correcting input`、`should ask for origin when missing`。

- [ ] **Step 2: 在测试顶部新增 mock 工厂**

在 `test/skills/RouteSkill.test.js` 的 `describe('RouteSkill')` 之前插入：

```js
// execute 会调用下面全部方法，缺一个就会被 catch 成"处理请求时出现问题"
function createMockSession(overrides = {}) {
  return {
    getLastDestination: jest.fn().mockReturnValue(null),
    clearPendingRouteInfo: jest.fn(),
    getPendingRouteInfo: jest.fn().mockReturnValue(null),
    getLastOrigin: jest.fn().mockReturnValue(null),
    getCurrentLocation: jest.fn().mockReturnValue(null),
    getLastSearchedLocation: jest.fn().mockReturnValue(null),
    getLastMentionedLocation: jest.fn().mockReturnValue(null),
    setPendingRouteInfo: jest.fn(),
    updateLastOrigin: jest.fn(),
    updateLastDestination: jest.fn(),
    addToLocationHistory: jest.fn(),
    ...overrides
  };
}
```

- [ ] **Step 3: 替换 4 处 mock（220 / 249 / 262 / 278 行附近）**

`should handle continue route`：
```js
      const session = createMockSession({
        getLastDestination: jest.fn().mockReturnValue('广州')
      });
```

`should handle pending route info`：
```js
      const session = createMockSession({
        getPendingRouteInfo: jest.fn().mockReturnValue({ origin: '上海' })
      });
```

`should handle correcting input`（原为 `const session = {}`）：
```js
      const session = createMockSession();
```

`should ask for origin when missing`：
```js
      const session = createMockSession();
```

- [ ] **Step 4: 跑测试确认转绿**

Run: `npx jest test/skills/RouteSkill.test.js 2>&1 | tail -20`
Expected: `Tests: 27 passed, 27 total`。若仍有失败，读失败详情补齐对应 mock（不要改实现）。

- [ ] **Step 5: Commit**

```bash
git add test/skills/RouteSkill.test.js
git commit -m "test: 补齐 RouteSkill 测试的 session mock，修复 4 个既有失败"
```

---

### Task 2: 治理 geocode 的请求风暴（变体上限 + 缓存）

**Files:**
- Modify: `src/services/mcp.js:15`（常量区）、`src/services/mcp.js:63-117`（`geocode`）、`src/services/mcp.js:119-286`（`generateAddressVariations`）、`src/services/mcp.js:483-519`（constructor）
- Create: `test/services/mcp.geocode.test.js`

**背景：** `generateAddressVariations` 目前会产出 90+ 个变体（后缀表约 85 项且含重复键，另有 234-273 行的「错字纠正」实际是把 `云/员/园/运/晕` 等字**替换成空串**，会把「白云山」变成「白山」），`geocode` 用 `for…of` 串行对每个变体发一次 HTTPS，且无缓存。`main.js:123` 与 `multiTurnTravelAssistant.js:733/895/896` 等调用点会放大成 O(n²)，单次请求可达数十秒。

**Interfaces:**
- Consumes: `MCP.httpGet(url)`（已存在，含超时与状态码校验）、`MCP.extractCityName(address)`（已存在）
- Produces: `mcp.geocode(address)`（签名与返回不变：`{longitude, latitude, adcode}` 或 `null`）、`mcp.generateAddressVariations(address)`（返回 ≤ 8 个变体）、`mcp.rememberGeocode(key, value)`（新增，内部缓存）

- [ ] **Step 1: 写失败测试**

Create `test/services/mcp.geocode.test.js`：

```js
const MCP = require('../../src/services/mcp');

const OK = JSON.stringify({
  status: '1',
  geocodes: [{ location: '113.1,23.2', adcode: '440111' }]
});

describe('MCP.geocode 请求治理', () => {
  let mcp;

  beforeEach(() => {
    mcp = new MCP('test-key');
    mcp.geocodeCache.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should cap address variations', () => {
    const list = mcp.generateAddressVariations('广州白云山风景名胜区');
    expect(list.length).toBeLessThanOrEqual(8);
  });

  it('should not mangle place names', () => {
    const list = mcp.generateAddressVariations('白云山');
    expect(list[0]).toBe('白云山');
    expect(list).not.toContain('白山');
  });

  it('should cache geocode result', async () => {
    const spy = jest.spyOn(mcp, 'httpGet').mockResolvedValue(OK);
    const first = await mcp.geocode('广州白云山');
    const second = await mcp.geocode('广州白云山');
    expect(first).toEqual({ longitude: 113.1, latitude: 23.2, adcode: '440111' });
    expect(second).toEqual(first);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('should stop at first successful variant', async () => {
    const spy = jest.spyOn(mcp, 'httpGet').mockResolvedValue(OK);
    await mcp.geocode('广州白云山风景名胜区');
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx jest test/services/mcp.geocode.test.js 2>&1 | tail -25`
Expected: 全部 FAIL（`geocodeCache` 不存在；变体数远超 8；「白云山」被改成「白山」）。

- [ ] **Step 3: 加常量与缓存容器**

在 `src/services/mcp.js` 顶部常量区（`REQUEST_TIMEOUT = 10000` 之后）追加：

```js
// 单次地理编码最多尝试的地址变体数（原实现可达 90+，会把请求耗时拖到数十秒）
const MAX_ADDRESS_VARIATIONS = 8;
// 地理编码结果缓存：同一地址短时间内不重复打高德
const GEOCODE_CACHE_TTL_MS = 5 * 60 * 1000;
const GEOCODE_CACHE_MAX = 500;
```

在 `MCP` 的 constructor 中追加 `this.geocodeCache = new Map();`

- [ ] **Step 4: 精简 generateAddressVariations**

把 `src/services/mcp.js:119-286` 整个方法替换为（删除后缀大表与「错字纠正」）：

```js
  // 生成地址变体：只保留"原地址 / 去后缀 / 加城市前缀"三类，数量恒定且可控
  generateAddressVariations(address) {
    const variations = [address];

    // 去掉交通/场所类后缀，高德对裸地名命中率更高
    const suffixMatch = address.match(
      /^(.*?)(地铁站|公交站|火车站|机场|汽车站|景区|风景名胜区|公园|广场|大学|医院|体育馆|博物馆|图书馆)$/
    );
    if (suffixMatch && suffixMatch[1]) {
      variations.push(suffixMatch[1]);
    }

    // 补城市前缀，解决"白云山"这类重名地点
    const city = this.extractCityName(address);
    if (city && !address.startsWith(city)) {
      variations.push(`${city}${address}`);
    }

    return [...new Set(variations)].filter(Boolean);
  }
```

- [ ] **Step 5: 给 geocode 加缓存与变体上限**

替换 `src/services/mcp.js:79-112` 的循环与兜底部分：

```js
      const cached = this.geocodeCache.get(cleanedAddress);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.value;
      }

      const addressVariations = this
        .generateAddressVariations(cleanedAddress)
        .slice(0, MAX_ADDRESS_VARIATIONS);

      for (const variation of addressVariations) {
        try {
          const cityName = this.extractCityName(variation);
          const encodedAddress = encodeURIComponent(variation);
          const encodedCity = encodeURIComponent(cityName);
          const url = `https://restapi.amap.com/v3/geocode/geo?key=${this.apiKey}&address=${encodedAddress}&city=${encodedCity}`;

          const data = await this.httpGet(url);
          const result = JSON.parse(data);

          if (
            result.status === '1' &&
            result.geocodes &&
            result.geocodes.length > 0
          ) {
            const location = result.geocodes[0].location.split(',');
            const geo = {
              longitude: parseFloat(location[0]),
              latitude: parseFloat(location[1]),
              adcode: result.geocodes[0].adcode
            };
            this.rememberGeocode(cleanedAddress, geo);
            return geo;
          }
        } catch (error) {
          // 单个变体失败，继续尝试下一个
          console.log(`地理编码变体失败: ${variation}`, error.message);
        }
      }

      // 所有变体都失败，尝试使用城市名称进行地理编码
      const fallback = await this.geocodeByCity(cleanedAddress);
      this.rememberGeocode(cleanedAddress, fallback);
      return fallback;
```

并在 `geocode` 方法之后新增：

```js
  // 缓存地理编码结果（含 null），避免同一地址反复打高德；超容量时淘汰最旧一项
  rememberGeocode(key, value) {
    if (this.geocodeCache.size >= GEOCODE_CACHE_MAX) {
      const oldestKey = this.geocodeCache.keys().next().value;
      this.geocodeCache.delete(oldestKey);
    }
    this.geocodeCache.set(key, {
      value,
      expiresAt: Date.now() + GEOCODE_CACHE_TTL_MS
    });
  }
```

- [ ] **Step 6: 跑测试确认转绿**

Run: `npx jest test/services/mcp.geocode.test.js 2>&1 | tail -20`
Expected: `Tests: 4 passed, 4 total`。

- [ ] **Step 7: 回归 + lint + Commit**

Run: `npx jest test/skills 2>&1 | tail -5`（预期 27+5 全绿）
Run: `npx eslint src/services/mcp.js test/services/mcp.geocode.test.js 2>&1 | tail -10`（新增行不得出现 `comma-dangle` / `quotes` / `no-undef`）
```bash
git add src/services/mcp.js test/services/mcp.geocode.test.js
git commit -m "fix: 限制地理编码变体数量并加结果缓存，避免单次请求打爆高德"
```

---

### Task 3: 删除 dialogManager 死代码并统一 LLM 输出 schema

**Files:**
- Modify: `src/session/dialogManager.js:219-257`（`parseIntentResponse`）、`358-389`（`generateFollowUpQuestion`）、`391-425`（`extractInfoFromText`）、`429-432`（`module.exports`）、`259`（`determineNextState` 的 `poi_search` 默认值）
- Create: `test/session/dialogManager.test.js`

**背景：** 这三个方法全仓零调用（含 `test/`），是老实现残留。更危险的是 `parseIntentResponse`（229-235 行）读取的字段是 `intent / intent_type / has_route_intent / missing_info`，而提示词（`dialogManager.js:112-117`）要求模型输出 `selected_skill / params / confidence`——schema 完全对不上。真正生效的解析在 `src/core/multiTurnTravelAssistant.js:714`（`this.skillManager.executeSkill(selected_skill, ...)`），读的是 `selected_skill`。删除死代码即可消除歧义。另 `determineNextState:260` 解构的 `poi_search` 恒为 `undefined`。

**Interfaces:**
- Consumes: 无
- Produces: `DialogManager.buildContextAwarePrompt(userInput, session)`、`DialogManager.determineNextState(...)`（保持签名不变，供 `multiTurnTravelAssistant.js:153` 与 `1226` 使用）

- [ ] **Step 1: 写失败测试**

Create `test/session/dialogManager.test.js`：

```js
const DialogManager = require('../../src/session/dialogManager');
const { ConversationSession } = require('../../src/session/conversationSession');

describe('DialogManager', () => {
  it('should not export dead parsers', () => {
    expect(DialogManager.parseIntentResponse).toBeUndefined();
    expect(DialogManager.generateFollowUpQuestion).toBeUndefined();
    expect(DialogManager.extractInfoFromText).toBeUndefined();
  });

  it('should ask model for selected_skill and wrap user input', () => {
    const session = new ConversationSession('test-session');
    const prompt = DialogManager.buildContextAwarePrompt('从广州去北京', session);
    expect(prompt).toContain('"selected_skill"');
    expect(prompt).toContain('<user_input>');
    expect(prompt).toContain('从广州去北京');
  });

  it('should not break when poi_search is missing', () => {
    const next = DialogManager.determineNextState(
      { intent: 'route', poi_search: undefined },
      new ConversationSession('test-session')
    );
    expect(next).toBeDefined();
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx jest test/session/dialogManager.test.js 2>&1 | tail -20`
Expected: 第 1 个用例 FAIL（三个方法仍被导出）。

- [ ] **Step 3: 删除三个死方法**

删除 `src/session/dialogManager.js` 中的 `parseIntentResponse`（219-257）、`generateFollowUpQuestion`（358-389）、`extractInfoFromText`（391-425），并把 `module.exports`（429-432）中对应的三行一并删除，只保留 `buildContextAwarePrompt` 与 `determineNextState`。

- [ ] **Step 4: 给 determineNextState 的 poi_search 补默认值**

把 `src/session/dialogManager.js:260` 的解构改为：

```js
    const { intent, poi_search: poiSearch = {} } = intentResult;
```

（若该方法内其它位置仍引用 `poi_search`，同步改为 `poiSearch`。）

- [ ] **Step 5: 全仓确认无残留引用**

Run: `rg -n "parseIntentResponse|generateFollowUpQuestion|extractInfoFromText" src test index.js`
Expected: 无输出（仅可能命中本任务新增测试中的 `toBeUndefined` 断言，属预期）。

- [ ] **Step 6: 跑测试 + 回归 + Commit**

Run: `npx jest test/session/dialogManager.test.js 2>&1 | tail -15`（预期 3 passed）
Run: `npx jest test/skills 2>&1 | tail -5`
```bash
git add src/session/dialogManager.js test/session/dialogManager.test.js
git commit -m "refactor: 删除 dialogManager 死代码，统一 LLM 输出为 selected_skill"
```

---

### Task 4: 删除 multiTurnTravelAssistant 的死代码

**Files:**
- Modify: `src/core/multiTurnTravelAssistant.js:723-745`（类内 `GeneralInfoSkill`）、`747-758`（`AskUserSkill`）、`760-800+`（`ShowMoreSkill`）、`870+`（`handlePlanRoute`）
- Test: `test/core/multiTurnTravelAssistant.test.js`（回归，不新增）

**背景：** `multiTurnTravelAssistant.js:714` 的分发走 `this.skillManager.executeSkill(...)`，`src/skills/` 下已有完整的 6 个 Skill。类内 723-800 行的三个同名 `Skill` 方法全仓无调用；`handlePlanRoute`（870 行起）同样全仓无调用（真正的路线规划在 `src/skills/RouteSkill.js:156`）。保留它们会让「改了 Skill 却没生效」成为常态。

**Interfaces:**
- Consumes: 无
- Produces: 无（纯删除）。`src/skills/RouteSkill.js:156 handlePlanRoute` 与 `SkillManager.executeSkill` 保持不变，是路线规划的唯一实现。

- [ ] **Step 1: 先确认零调用**

Run: `rg -n "handlePlanRoute|this\.GeneralInfoSkill|this\.AskUserSkill|this\.ShowMoreSkill" src test index.js`
Expected: 只出现 `src/skills/RouteSkill.js`（156 定义 / 491 调用）与 `src/core/multiTurnTravelAssistant.js` 的定义处；`multiTurn` 中不得有任何 `this.XXXSkill(` 调用点。

- [ ] **Step 2: 写保护性测试**

在 `test/core/multiTurnTravelAssistant.test.js` 末尾追加（若该文件依赖真实 API 导致整体失败，可新建 `test/core/multiTurnDeadCode.test.js`）：

```js
const MultiTurnTravelAssistant = require('../../src/core/multiTurnTravelAssistant');

describe('MultiTurnTravelAssistant 死代码清理', () => {
  it('should not redefine skills inside the assistant', () => {
    const assistant = new MultiTurnTravelAssistant();
    expect(assistant.GeneralInfoSkill).toBeUndefined();
    expect(assistant.AskUserSkill).toBeUndefined();
    expect(assistant.ShowMoreSkill).toBeUndefined();
    expect(assistant.handlePlanRoute).toBeUndefined();
  });
});
```

- [ ] **Step 3: 跑测试确认失败**

Run: `npx jest test/core/multiTurnDeadCode.test.js 2>&1 | tail -15`
Expected: FAIL（四个方法仍然存在）。

- [ ] **Step 4: 删除三个类内 Skill 与 handlePlanRoute**

删除 `src/core/multiTurnTravelAssistant.js` 中：
- 类内 `async GeneralInfoSkill(params, session)`（723 行起）
- 类内 `async AskUserSkill(params, session)`（747 行起）
- 类内 `async ShowMoreSkill(params, session)`（760 行起，删除到该方法结束的 `}`，注意不要误删后续方法）
- `async handlePlanRoute(params, session)`（870 行起）

删除后检查 `executeInstruction`（约 690-715 行）仍以 `return await this.skillManager.executeSkill(...)` 结尾，且类括号配对正确。

- [ ] **Step 5: 语法与回归**

Run: `node --check src/core/multiTurnTravelAssistant.js`
Run: `npx jest test/core/multiTurnDeadCode.test.js 2>&1 | tail -10`（预期 PASS）
Run: `npx jest test/skills 2>&1 | tail -5`（预期全绿）

- [ ] **Step 6: Commit**

```bash
git add src/core/multiTurnTravelAssistant.js test/core/multiTurnDeadCode.test.js
git commit -m "refactor: 删除 multiTurn 内重复的 Skill 实现与未使用的 handlePlanRoute"
```

---

### Task 5: 收敛路线规划的两套遗留实现（reactLoop / localReact）

**Files:**
- Modify: `src/services/llm.js:245`（`reactLoop`）、`src/services/llm.js:823`（`localReact`）
- Modify: `src/core/main.js:87`（`reactLoop` 的唯一调用点）
- Modify: `src/core/multiTurnTravelAssistant.js:204`（`localReact` 的唯一调用点）
- Reference: `src/skills/RouteSkill.js:156`（目标唯一实现）
- Create: `test/core/routeConvergence.test.js`

**背景：** 目前三处在做同一件事：`llm.reactLoop`（仅 `main.js:87` 调用）、`llm.localReact`（仅 `multiTurnTravelAssistant.js:204` 调用）、`RouteSkill.handlePlanRoute`（主链路，由 `SkillManager` 分发）。前两者内部各自重复做了「意图判断 → 地理编码 → 拼文案」，且都调用 `tools.geocode`，与 Task 2 的请求放大叠加。目标：路线规划只保留 `RouteSkill` 一套，`llm.js` 中的两个方法降级为「兜底问答」，不再自己拼路线结果。

**Interfaces:**
- Consumes: `RouteSkill.handlePlanRoute(params, session)` → 返回 `{thought, answer, data}`；`params` 为 `{origin, destination, mode, originalMessage}`；`session` 为 `ConversationSession` 实例
- Produces: `llm.reactLoop(userInput, tools)` 与 `llm.localReact(userInput, tools)` 的返回结构**保持不变**（`reactLoop` → `{thought, answer}`；`localReact` → `{handled, thought, answer, lastOrigin, lastDestination, lastMentionedLocation}`），调用方无需改动

- [ ] **Step 1: 写行为快照测试（锁住当前对外行为）**

Create `test/core/routeConvergence.test.js`：

```js
const RouteSkill = require('../../src/skills/RouteSkill');
const { ConversationSession } = require('../../src/session/conversationSession');

describe('路线规划实现收敛', () => {
  it('should expose route planning only through RouteSkill', () => {
    const session = new ConversationSession('converge-test');
    const skill = new RouteSkill(
      { geocode: jest.fn(), getDirections: jest.fn() },
      {}
    );
    expect(typeof skill.handlePlanRoute).toBe('function');
    expect(typeof skill.execute).toBe('function');
  });

  it('should return the unified route result shape', async () => {
    const session = new ConversationSession('converge-test');
    const skill = new RouteSkill(
      {
        geocode: jest
          .fn()
          .mockResolvedValue({ longitude: 113.1, latitude: 23.2, adcode: '440100' }),
        getDirections: jest.fn().mockResolvedValue([
          { type: '驾车', duration: '30分钟', cost: '¥20', distance: '10000' }
        ])
      },
      {}
    );
    const result = await skill.handlePlanRoute(
      { origin: '广州', destination: '深圳' },
      session
    );
    expect(result).toHaveProperty('thought');
    expect(result).toHaveProperty('answer');
    expect(typeof result.answer).toBe('string');
  });
});
```

- [ ] **Step 2: 跑测试确认基线**

Run: `npx jest test/core/routeConvergence.test.js 2>&1 | tail -15`
Expected: PASS（此测试锁定 `RouteSkill` 的对外契约，后续每步都要保持绿）。

- [ ] **Step 3: 让 main.js 的路线请求走 RouteSkill**

在 `src/core/main.js:87` 调用 `this.llm.reactLoop(...)` 之前插入分支：当输入命中路线意图时，构造临时 `ConversationSession` 并调用 `RouteSkill.handlePlanRoute`，把结果映射回 `reactLoop` 的返回结构 `{thought, answer}`：

```js
      // 路线规划统一走 RouteSkill：llm.reactLoop 不再自己拼路线结果
      if (this.routeSkill && this.isRouteRequest(userInput)) {
        const session = new ConversationSession(`plan-${Date.now()}`);
        const routeResult = await this.routeSkill.handlePlanRoute(
          { origin, destination, originalMessage: userInput },
          session
        );
        return { thought: routeResult.thought, answer: routeResult.answer };
      }
```

（`origin` / `destination` 取自已有的意图解析结果；`isRouteRequest` 用一个简单的关键词判断，不要引入新依赖。）

- [ ] **Step 4: 让 multiTurn 不再依赖 localReact 拼路线**

在 `src/core/multiTurnTravelAssistant.js:204` 处，把「命中路线意图 → `localReact`」改为「命中路线意图 → `skillManager.executeSkill('RouteSkill', params, session)`」，`localReact` 仅保留为非路线意图的兜底：

```js
      if (this.isRouteIntent(instruction)) {
        return await this.skillManager.executeSkill('RouteSkill', params, session);
      }
      return await this.llm.localReact(userInput, tools);
```

- [ ] **Step 5: 删除两个方法中已迁移的路线分支**

删除 `llm.reactLoop`（245 行起）与 `llm.localReact`（823 行起）中「地理编码 + 路线文案拼接」的分支（含 `llm.js:263-266` 的占位文案、`939/968/1059/1071/1101/1123` 的路线分流），保留其余兜底问答逻辑。两处方法顶部加注释：

```js
  // 路线规划已统一由 src/skills/RouteSkill.js 负责，这里只做非路线意图的兜底问答
```

- [ ] **Step 6: 跑快照测试与回归**

Run: `npx jest test/core/routeConvergence.test.js 2>&1 | tail -10`（必须 PASS）
Run: `npx jest test/skills 2>&1 | tail -5`（必须全绿）
Run: `rg -n "reactLoop|localReact" src test`（确认仅剩各自 1 个调用点，且不含路线拼接逻辑）

- [ ] **Step 7: lint + Commit**

Run: `npx eslint src/services/llm.js src/core/main.js src/core/multiTurnTravelAssistant.js 2>&1 | tail -10`
```bash
git add src/services/llm.js src/core/main.js src/core/multiTurnTravelAssistant.js test/core/routeConvergence.test.js
git commit -m "refactor: 路线规划收敛到 RouteSkill，reactLoop/localReact 只做兜底"
```

---

## 验收清单（全部任务完成后）

- [ ] `npx jest test/skills test/services test/session test/core/routeConvergence.test.js` 全绿（`test/main.test.js` 与 `test/core/multiTurnTravelAssistant.test.js` 需联网，与 HEAD 基线对比不得新增失败）
- [ ] `npx eslint src test` 不出现本轮新增的错误类别（`comma-dangle` / `quotes` / `no-undef` / `no-unused-vars`）
- [ ] `rg -n "Math.random" src/services/mcp.js` 无输出（上一轮已清零，本轮不得回退）
- [ ] `rg -n "parseIntentResponse|generateFollowUpQuestion|extractInfoFromText" src` 无输出
- [ ] 手工冒烟：启动服务后 `/api/session` → `/api/chat`（「从广州到北京」）→ `/api/chat`（「那从这出发呢」）能拿到路线结果且上下文连续

## 风险与回滚

- 每个任务一个 commit，任一任务出问题可 `git revert <commit>` 单独回滚。
- Task 5 改动跨 3 个文件且影响主链路，必须等 Task 2/3/4 全部完成后再开始，并保持 Step 2 的快照测试常绿作为护栏。
- 无网络环境下 `test/main.test.js`、`test/core/multiTurnTravelAssistant.test.js` 会失败，判定回归时以「与 HEAD 基线失败数一致」为准。
