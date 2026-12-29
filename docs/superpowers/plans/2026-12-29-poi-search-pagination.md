# POI 搜索分页与「查看更多」页面 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 参照高德实现「搜索周边全部/分类 POI → 结果页只显示前 10 条 → 点『查看更多』跳转完整结果页并滚动自动加载下一页」，同时提供独立搜索页入口与聊天内「查看更多」跳转。

**Architecture:** 后端在 `mcp.js` 增加分页版高德周边搜索 `searchNearbyPage()`，新增无状态服务 `src/services/poiSearch.js`（分类映射 / 中心点解析 / 分页搜索）与 `POST /api/poi/search` 路由，并给静态托管加 SPA 回退；前端引入 `vue-router`，新增 `stores/search.js`、`SearchBar/PoiListItem` 组件与 `SearchView/SearchMoreView` 页面，聊天页迁入 `ChatView.vue` 并加「查看更多」/搜索入口。聊天侧 `POISkill` 展示数由 5 改为 10，`ShowMoreSkill` 与 `/api/chat` 契约保持不变。

**Tech Stack:** Node.js 18+、原生 `http`、Jest、Vue 3（`<script setup>`）、Pinia、vue-router 4、Vite、Vitest + `@vue/test-utils`。

## Global Constraints

- 高德 `place/around` 单页最多 `offset=25`、`page_num` 范围 `1..100`，越界必须夹紧。
- 分类映射固定：`all→不限`、`food→050000`、`sight→110000`、`hotel→100000`、`shopping→060000`。
- 证据与设计来源：`docs/superpowers/specs/2026-12-29-poi-search-pagination-design.md`。
- 不修改 `/api/chat` 请求/响应契约、不改 `ShowMoreSkill.js`、不变更现有 `mcp.searchNearby()` 签名与行为。
- 代码风格（Jest/ESLint/Prettier）：单引号、语句结尾分号、无尾随逗号、2 空格缩进、LF 行尾、`arrowParens: 'avoid'`（`x => x`）。
- 测试框架：后端 Jest（`npx jest <file>`），前端 Vitest（`cd web; npx vitest run --environment jsdom <file>`）。
- 保留 `server.js` 现有静态文件安全防护（`blockedDirs`、隐藏文件、路径穿越检查）不被绕过；SPA 回退只在未被拦截的 GET 路径上生效。

---

### Task 1: 高德分页查询 `mcp.searchNearbyPage`

**Files:**
- Modify: `src/services/mcp.js:1264`（在 `searchNearby()` 方法之后、类结束 `}` 之前插入新方法）
- Test: `test/services/mcp.searchNearbyPage.test.js`（新建）

**Interfaces:**
- Consumes: `MCP.httpGet(url)`（已有，返回响应字符串）、`this.apiKey`。
- Produces: `async searchNearbyPage(location, options) => { pois: Poi[], total: number }`
  - `location`: `{ longitude: number, latitude: number }`
  - `options`: `{ keywords?, types?, radius?, page?, pageSize? }`
  - `Poi`: `{ name, address, distance, location: { longitude, latitude }, tel, type }`

- [ ] **Step 1: 写失败测试**

创建 `test/services/mcp.searchNearbyPage.test.js`：

```js
const MCP = require('../../src/services/mcp');

describe('MCP.searchNearbyPage', () => {
  let mcp;

  beforeEach(() => {
    mcp = new MCP('test-key');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('拼装分页、类型与关键词参数并返回总数', async () => {
    const spy = jest.spyOn(mcp, 'httpGet').mockResolvedValue(
      JSON.stringify({
        status: '1',
        count: '47',
        pois: [
          {
            name: 'A',
            address: 'addr',
            distance: '120',
            location: '120.1,30.2',
            tel: '',
            type: '餐饮服务'
          }
        ]
      })
    );

    const res = await mcp.searchNearbyPage(
      { longitude: 120, latitude: 30 },
      { keywords: '火锅', types: '050000', radius: 3000, page: 2, pageSize: 25 }
    );

    expect(spy).toHaveBeenCalledTimes(1);
    const url = spy.mock.calls[0][0];
    expect(url).toContain('page_num=2');
    expect(url).toContain('offset=25');
    expect(url).toContain('types=050000');
    expect(url).toContain(`keywords=${encodeURIComponent('火锅')}`);
    expect(url).toContain('radius=3000');
    expect(res.total).toBe(47);
    expect(res.pois).toEqual([
      {
        name: 'A',
        address: 'addr',
        distance: 120,
        location: { longitude: 120.1, latitude: 30.2 },
        tel: '',
        type: '餐饮服务'
      }
    ]);
  });

  it('夹紧分页参数且不传空 keywords/types', async () => {
    const spy = jest
      .spyOn(mcp, 'httpGet')
      .mockResolvedValue(JSON.stringify({ status: '1', count: '0', pois: [] }));

    await mcp.searchNearbyPage(
      { longitude: 120, latitude: 30 },
      { keywords: '', types: '', page: 999, pageSize: 100 }
    );

    const url = spy.mock.calls[0][0];
    expect(url).toContain('page_num=100');
    expect(url).toContain('offset=25');
    expect(url).not.toContain('keywords=');
    expect(url).not.toContain('types=');
  });

  it('count 缺失时回退为结果条数', async () => {
    jest.spyOn(mcp, 'httpGet').mockResolvedValue(
      JSON.stringify({
        status: '1',
        pois: [
          {
            name: 'B',
            address: '',
            distance: '10',
            location: '120,30',
            tel: '',
            type: ''
          }
        ]
      })
    );

    const res = await mcp.searchNearbyPage(
      { longitude: 120, latitude: 30 },
      {}
    );
    expect(res.total).toBe(1);
  });

  it('高德失败或请求异常时返回空结果', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(mcp, 'httpGet').mockRejectedValue(new Error('network'));

    const res = await mcp.searchNearbyPage(
      { longitude: 120, latitude: 30 },
      {}
    );
    expect(res).toEqual({ pois: [], total: 0 });
  });

  it('缺少坐标时返回空结果且不发请求', async () => {
    const spy = jest.spyOn(mcp, 'httpGet');

    const res = await mcp.searchNearbyPage(null, {});
    expect(res).toEqual({ pois: [], total: 0 });
    expect(spy).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx jest test/services/mcp.searchNearbyPage.test.js`
Expected: FAIL，报错 `mcp.searchNearbyPage is not a function`。

- [ ] **Step 3: 实现 `searchNearbyPage`**

在 `src/services/mcp.js` 中，`searchNearby` 方法结束的 `}`（当前约 `:1264`）之后、类的结束 `}` 之前插入：

```js
  async searchNearbyPage(location, options = {}) {
    try {
      if (
        !location ||
        !Number.isFinite(location.longitude) ||
        !Number.isFinite(location.latitude)
      ) {
        return { pois: [], total: 0 };
      }

      const pageRaw = Number.parseInt(options.page, 10);
      const pageSizeRaw = Number.parseInt(options.pageSize, 10);
      const page = Math.min(Math.max(Number.isFinite(pageRaw) ? pageRaw : 1, 1), 100);
      const pageSize = Math.min(
        Math.max(Number.isFinite(pageSizeRaw) ? pageSizeRaw : 25, 1),
        25
      );
      const radiusRaw = Number(options.radius);
      const radius = Number.isFinite(radiusRaw) && radiusRaw > 0 ? radiusRaw : 3000;
      const keywords = options.keywords ? String(options.keywords).trim() : '';
      const types = options.types ? String(options.types).trim() : '';

      const params = [
        `key=${this.apiKey}`,
        `location=${location.longitude},${location.latitude}`,
        `radius=${radius}`,
        'sortrule=distance',
        `page_num=${page}`,
        `offset=${pageSize}`
      ];
      if (keywords) {
        params.push(`keywords=${encodeURIComponent(keywords)}`);
      }
      if (types) {
        params.push(`types=${encodeURIComponent(types)}`);
      }
      const url = `https://restapi.amap.com/v3/place/around?${params.join('&')}`;

      const data = await this.httpGet(url);
      const result = JSON.parse(data);

      if (result.status !== '1' || !Array.isArray(result.pois)) {
        return { pois: [], total: 0 };
      }

      const pois = result.pois.map(poi => ({
        name: poi.name,
        address: poi.address || '',
        distance: parseInt(poi.distance, 10) || 0,
        location: {
          longitude: parseFloat(String(poi.location).split(',')[0]),
          latitude: parseFloat(String(poi.location).split(',')[1])
        },
        tel: poi.tel || '',
        type: poi.type || ''
      }));
      const parsedTotal = parseInt(result.count, 10);
      return {
        pois,
        total: Number.isFinite(parsedTotal) ? parsedTotal : pois.length
      };
    } catch (error) {
      console.error('POI分页搜索失败:', error);
      return { pois: [], total: 0 };
    }
  }
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx jest test/services/mcp.searchNearbyPage.test.js test/services/mcp.geocode.test.js`
Expected: 全部 PASS。

- [ ] **Step 5: 提交**

```powershell
git add src/services/mcp.js test/services/mcp.searchNearbyPage.test.js; git commit -m "feat(mcp): 新增高德周边搜索分页查询 searchNearbyPage"
```

---

### Task 2: 搜索服务 `src/services/poiSearch.js`

**Files:**
- Create: `src/services/poiSearch.js`
- Test: `test/services/poiSearch.test.js`

**Interfaces:**
- Consumes: `mcp.searchNearbyPage(location, options)`（Task 1）、`mcp.geocode(name)`（已有，返回 `{ longitude, latitude, ... } | null`）。
- Produces:
  - `CATEGORY_TYPES`、`CATEGORY_ALIASES`、`DEFAULT_CATEGORY`
  - `resolveSearchFilter(keyword, category) => { category, keywords, types }`
  - `resolveCenter(params, mcp) => Promise<{ name, latitude, longitude } | null>`
  - `searchPoi(params, { mcp }) => Promise<{ ok: true, data } | { ok: false, status, error }>`，`data = { center, lat, lng, category, keyword, page, pageSize, total, hasMore, items }`，`items[i] = { name, distance, address, tel, type, lng, lat }`

- [ ] **Step 1: 写失败测试**

创建 `test/services/poiSearch.test.js`：

```js
const {
  resolveSearchFilter,
  resolveCenter,
  searchPoi
} = require('../../src/services/poiSearch');

describe('resolveSearchFilter', () => {
  it('全部 + 空关键词不限定类型', () => {
    expect(resolveSearchFilter('', 'all')).toEqual({
      category: 'all',
      keywords: '',
      types: ''
    });
  });

  it('全部 + 普通关键词只传关键词', () => {
    expect(resolveSearchFilter('火锅', 'all')).toEqual({
      category: 'all',
      keywords: '火锅',
      types: ''
    });
  });

  it('分类 + 关键词同时生效', () => {
    expect(resolveSearchFilter('火锅', 'food')).toEqual({
      category: 'food',
      keywords: '火锅',
      types: '050000'
    });
  });

  it('全部 + 分类别名关键词转为分类并丢弃关键词', () => {
    expect(resolveSearchFilter('美食', 'all')).toEqual({
      category: 'food',
      keywords: '',
      types: '050000'
    });
    expect(resolveSearchFilter('好玩的', 'all')).toEqual({
      category: 'sight',
      keywords: '',
      types: '110000'
    });
  });

  it('分类与关键词别名一致时丢弃关键词', () => {
    expect(resolveSearchFilter('美食', 'food')).toEqual({
      category: 'food',
      keywords: '',
      types: '050000'
    });
  });

  it('非法分类回退为 all', () => {
    expect(resolveSearchFilter('', 'unknown')).toEqual({
      category: 'all',
      keywords: '',
      types: ''
    });
  });
});

describe('resolveCenter', () => {
  it('坐标优先且不调用 geocode', async () => {
    const mcp = { geocode: jest.fn() };
    const center = await resolveCenter(
      { center: '杭州西湖', lat: 30.2, lng: 120.1 },
      mcp
    );
    expect(center).toEqual({
      name: '杭州西湖',
      latitude: 30.2,
      longitude: 120.1
    });
    expect(mcp.geocode).not.toHaveBeenCalled();
  });

  it('仅有地名时调用 geocode 解析坐标', async () => {
    const mcp = {
      geocode: jest.fn().mockResolvedValue({ longitude: 120.1, latitude: 30.2 })
    };
    const center = await resolveCenter({ center: '杭州西湖' }, mcp);
    expect(center).toEqual({
      name: '杭州西湖',
      latitude: 30.2,
      longitude: 120.1
    });
  });

  it('geocode 失败或缺少中心返回 null', async () => {
    const mcp = { geocode: jest.fn().mockResolvedValue(null) };
    expect(await resolveCenter({ center: '不存在' }, mcp)).toBeNull();
    expect(await resolveCenter({}, mcp)).toBeNull();
  });
});

describe('searchPoi', () => {
  it('缺少中心返回 400 且不调用高德', async () => {
    const mcp = {
      geocode: jest.fn().mockResolvedValue(null),
      searchNearbyPage: jest.fn()
    };
    const res = await searchPoi({ center: '未知' }, { mcp });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(400);
    expect(mcp.searchNearbyPage).not.toHaveBeenCalled();
  });

  it('映射分页结果并计算 hasMore', async () => {
    const mcp = {
      searchNearbyPage: jest.fn().mockResolvedValue({
        pois: [
          {
            name: 'A',
            address: 'addr',
            distance: 100,
            location: { longitude: 120.1, latitude: 30.2 },
            tel: '123',
            type: 't'
          }
        ],
        total: 60
      })
    };
    const res = await searchPoi(
      { lat: 30.2, lng: 120.1, category: 'food', page: 1, pageSize: 25 },
      { mcp }
    );
    expect(res.ok).toBe(true);
    expect(mcp.searchNearbyPage).toHaveBeenCalledWith(
      { longitude: 120.1, latitude: 30.2 },
      { keywords: '', types: '050000', radius: 3000, page: 1, pageSize: 25 }
    );
    expect(res.data.total).toBe(60);
    expect(res.data.hasMore).toBe(true);
    expect(res.data.items[0]).toEqual({
      name: 'A',
      distance: 100,
      address: 'addr',
      tel: '123',
      type: 't',
      lng: 120.1,
      lat: 30.2
    });
  });

  it('到达最大页数时 hasMore 为 false', async () => {
    const mcp = {
      searchNearbyPage: jest.fn().mockResolvedValue({ pois: [], total: 99999 })
    };
    const res = await searchPoi({ lat: 1, lng: 2, page: 100 }, { mcp });
    expect(res.data.page).toBe(100);
    expect(res.data.hasMore).toBe(false);
  });

  it('非法 page/pageSize 夹紧到合法范围', async () => {
    const mcp = {
      searchNearbyPage: jest.fn().mockResolvedValue({ pois: [], total: 0 })
    };
    const res = await searchPoi(
      { lat: 1, lng: 2, page: -5, pageSize: 100 },
      { mcp }
    );
    expect(mcp.searchNearbyPage).toHaveBeenCalledWith(
      { longitude: 2, latitude: 1 },
      { keywords: '', types: '', radius: 3000, page: 1, pageSize: 25 }
    );
    expect(res.data.page).toBe(1);
    expect(res.data.pageSize).toBe(25);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx jest test/services/poiSearch.test.js`
Expected: FAIL，`Cannot find module '../../src/services/poiSearch'`。

- [ ] **Step 3: 实现 `src/services/poiSearch.js`**

```js
const CATEGORY_TYPES = {
  food: '050000',
  sight: '110000',
  hotel: '100000',
  shopping: '060000'
};

const CATEGORY_ALIASES = {
  美食: 'food',
  餐厅: 'food',
  好吃的: 'food',
  吃饭: 'food',
  景点: 'sight',
  好玩的: 'sight',
  逛逛: 'sight',
  酒店: 'hotel',
  住宿: 'hotel',
  住: 'hotel',
  购物: 'shopping',
  商场: 'shopping'
};

const DEFAULT_CATEGORY = 'all';
const DEFAULT_PAGE = 1;
const MAX_PAGE = 100;
const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 25;
const DEFAULT_RADIUS = 3000;
const MAX_CENTER_LENGTH = 100;
const MAX_KEYWORD_LENGTH = 50;
const MAX_COORD = 180;

function clampInt(value, min, max, fallback) {
  const num = Number.parseInt(value, 10);
  if (!Number.isFinite(num)) {
    return fallback;
  }
  return Math.min(Math.max(num, min), max);
}

function normalizeCategory(category) {
  const key = String(category || '')
    .trim()
    .toLowerCase();
  return CATEGORY_TYPES[key] ? key : DEFAULT_CATEGORY;
}

function findAlias(keyword) {
  if (!keyword) {
    return null;
  }
  const aliases = Object.keys(CATEGORY_ALIASES);
  return (
    aliases.find(alias => keyword === alias) ||
    aliases.find(alias => alias.length >= 2 && keyword.includes(alias)) ||
    null
  );
}

function resolveSearchFilter(keyword, category) {
  const rawKeyword = String(keyword || '')
    .trim()
    .slice(0, MAX_KEYWORD_LENGTH);
  const normalized = normalizeCategory(category);
  let finalCategory = normalized;
  let finalKeywords = rawKeyword;

  if (rawKeyword) {
    const alias = findAlias(rawKeyword);
    if (alias && CATEGORY_ALIASES[alias] === normalized) {
      finalKeywords = '';
    } else if (alias && normalized === DEFAULT_CATEGORY) {
      finalCategory = CATEGORY_ALIASES[alias];
      finalKeywords = '';
    }
  }

  return {
    category: finalCategory,
    keywords: finalKeywords,
    types: CATEGORY_TYPES[finalCategory] || ''
  };
}

function toFiniteNumber(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

async function resolveCenter(params = {}, mcp) {
  const lat = toFiniteNumber(params.lat);
  const lng = toFiniteNumber(params.lng);
  const rawName =
    typeof params.center === 'string' ? params.center.trim() : '';
  const name = rawName.slice(0, MAX_CENTER_LENGTH);

  if (
    lat !== null &&
    lng !== null &&
    Math.abs(lat) <= MAX_COORD &&
    Math.abs(lng) <= MAX_COORD
  ) {
    return {
      name: name || `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      latitude: lat,
      longitude: lng
    };
  }

  if (!name) {
    return null;
  }

  const geo = await mcp.geocode(name);
  const geoLat = toFiniteNumber(geo && geo.latitude);
  const geoLng = toFiniteNumber(geo && geo.longitude);
  if (geoLat === null || geoLng === null) {
    return null;
  }
  return { name, latitude: geoLat, longitude: geoLng };
}

function toPoiItem(poi) {
  return {
    name: poi.name || '',
    distance: Number.isFinite(poi.distance) ? poi.distance : 0,
    address: poi.address || '',
    tel: poi.tel || '',
    type: poi.type || '',
    lng: poi.location ? poi.location.longitude : null,
    lat: poi.location ? poi.location.latitude : null
  };
}

async function searchPoi(params = {}, { mcp } = {}) {
  if (!mcp) {
    return { ok: false, status: 500, error: '搜索服务不可用' };
  }
  const center = await resolveCenter(params, mcp);
  if (!center) {
    return { ok: false, status: 400, error: '缺少有效的搜索中心点' };
  }
  const page = clampInt(params.page, 1, MAX_PAGE, DEFAULT_PAGE);
  const pageSize = clampInt(
    params.pageSize,
    1,
    MAX_PAGE_SIZE,
    DEFAULT_PAGE_SIZE
  );
  const filter = resolveSearchFilter(params.keyword, params.category);
  const { pois, total } = await mcp.searchNearbyPage(
    { longitude: center.longitude, latitude: center.latitude },
    {
      keywords: filter.keywords,
      types: filter.types,
      radius: DEFAULT_RADIUS,
      page,
      pageSize
    }
  );
  const safeTotal = Number.isFinite(total) ? total : (pois || []).length;
  return {
    ok: true,
    data: {
      center: center.name,
      lat: center.latitude,
      lng: center.longitude,
      category: filter.category,
      keyword: filter.keywords,
      page,
      pageSize,
      total: safeTotal,
      hasMore: page * pageSize < safeTotal && page < MAX_PAGE,
      items: (pois || []).map(toPoiItem)
    }
  };
}

module.exports = {
  CATEGORY_TYPES,
  CATEGORY_ALIASES,
  DEFAULT_CATEGORY,
  resolveSearchFilter,
  resolveCenter,
  searchPoi
};
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx jest test/services/poiSearch.test.js`
Expected: 全部 PASS。

- [ ] **Step 5: 提交**

```powershell
git add src/services/poiSearch.js test/services/poiSearch.test.js; git commit -m "feat(poi): 新增分类映射与分页搜索服务 poiSearch"
```

---

### Task 3: `POST /api/poi/search` 路由与 SPA 回退

**Files:**
- Modify: `src/server/server.js:12`（require 区）、`:285`（`/api/chat` 路由之前插入新路由）、`:373-379`（静态文件 ENOENT 分支）

**Interfaces:**
- Consumes: `searchPoi(params, { mcp })`（Task 2）、`multiTurnAssistant.mcp`（现有实例）。
- Produces: `POST /api/poi/search`：请求体 `{ center?, lat?, lng?, keyword?, category?, page?, pageSize? }` → `200 { success: true, data }`（`data` 即 `searchPoi` 的返回）；中心缺失 → `400 { success: false, error: '缺少有效的搜索中心点' }`；JSON 非法 → `400 { success: false, error: '请求体格式错误' }`。任意无扩展名 GET 路径（非 `/api/*` 且未被安全规则拦截）回退返回 `web/dist/index.html`。

- [ ] **Step 1: 修改 `src/server/server.js` 引入搜索服务**

在 `const { sanitizeUserInput } = require('../utils/inputGuard');` 之后新增：

```js
const { searchPoi } = require('../services/poiSearch');
```

- [ ] **Step 2: 新增 `/api/poi/search` 路由**

在 `if (req.url === '/api/chat' && req.method === 'POST') {`（约 `:285`）之前插入：

```js
  if (req.url === '/api/poi/search' && req.method === 'POST') {
    readJsonBody(req, res, async body => {
      let payload;
      try {
        payload = JSON.parse(body);
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: '请求体格式错误' }));
        return;
      }
      try {
        const result = await searchPoi(payload || {}, {
          mcp: multiTurnAssistant.mcp
        });
        if (!result.ok) {
          res.writeHead(result.status, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: false, error: result.error }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, data: result.data }));
      } catch (error) {
        logger.error('POI搜索错误:', error);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            success: false,
            error: error.message
          })
        );
      }
    });
    return;
  }
```

- [ ] **Step 3: 静态托管增加 SPA 回退**

在 `server.js` 的静态文件处理段，`const contentType = ...`（约 `:371`）之后新增：

```js
  const isSpaRoute =
    req.method === 'GET' &&
    !requestedPath.startsWith('/api/') &&
    path.extname(requestedPath) === '';
```

并把 `fs.readFile(filePath, ...)` 回调里的 ENOENT 分支（约 `:375-379`）从：

```js
      if (error.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/html' });
        res.end('<h1>404 - 页面未找到</h1>', 'utf-8');
      } else {
```

替换为：

```js
      if (error.code === 'ENOENT' && isSpaRoute) {
        fs.readFile(
          path.join(staticRoot, 'index.html'),
          (indexError, indexContent) => {
            if (indexError) {
              res.writeHead(404, { 'Content-Type': 'text/html' });
              res.end('<h1>404 - 页面未找到</h1>', 'utf-8');
              return;
            }
            res.writeHead(200, { 'Content-Type': 'text/html' });
            res.end(indexContent, 'utf-8');
          }
        );
      } else if (error.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/html' });
        res.end('<h1>404 - 页面未找到</h1>', 'utf-8');
      } else {
```

- [ ] **Step 4: 手工验证接口与回退**

先构建前端产物（`web/dist/index.html` 需存在）：

Run: `npm run build`
Expected: `vite build` 成功。

启动服务（需 `.env` 中配置了 `MAP_API_KEY`；PowerShell 另开窗口或用后台任务运行）：

Run: `node src/server/server.js`

验证（PowerShell 新终端）：

```powershell
Invoke-RestMethod -Method Post -Uri http://localhost:3001/api/poi/search -ContentType 'application/json' -Body '{"center":"杭州西湖","category":"food","page":1}'
```

Expected: 返回对象包含 `success : True` 与 `data.center` / `data.page=1` / `data.pageSize=25` / `data.items`。

```powershell
try { Invoke-RestMethod -Method Post -Uri http://localhost:3001/api/poi/search -ContentType 'application/json' -Body '{"center":""}' } catch { $_.Exception.Response.StatusCode.value__; $_.ErrorDetails.Message }
```

Expected: 状态码 `400`，错误体包含 `缺少有效的搜索中心点`。

```powershell
(Invoke-WebRequest -Uri http://localhost:3001/search -UseBasicParsing).StatusCode
(Invoke-WebRequest -Uri http://localhost:3001/search -UseBasicParsing).Headers['Content-Type']
```

Expected: `200` 且 `Content-Type` 为 `text/html`（返回前端 `index.html`，而不是 404）。

```powershell
try { Invoke-WebRequest -Uri http://localhost:3001/api/not-exist -UseBasicParsing } catch { $_.Exception.Response.StatusCode.value__ }
```

Expected: `404`（`/api/*` 不走 SPA 回退）。

验证完停止服务（Ctrl+C）。

- [ ] **Step 5: 提交**

```powershell
git add src/server/server.js; git commit -m "feat(server): 新增 POST /api/poi/search 与 SPA 路由回退"
```

---

### Task 4: `POISkill` 展示前 10 条并输出分类 / 是否还有更多

**Files:**
- Modify: `src/skills/POISkill.js:1-5`（顶部引入）、`:132-157`（展示与返回 data）
- Test: `test/skills/POISkill.test.js`（新建）

**Interfaces:**
- Consumes: `resolveSearchFilter(keyword, category)`（Task 2）。
- Produces: `POISkill.execute()` 返回的 `data` 新增字段：`category: 'all'|'food'|'sight'|'hotel'|'shopping'`、`hasMore: boolean`；`data.results` 最多 10 条；`session.setLastPoiIndex(10)`。

- [ ] **Step 1: 写失败测试**

创建 `test/skills/POISkill.test.js`：

```js
const POISkill = require('../../src/skills/POISkill');

function createSession() {
  return {
    currentLat: null,
    currentLng: null,
    getLastSearchedLocation: jest.fn().mockReturnValue(null),
    getLastDestination: jest.fn().mockReturnValue(null),
    getLastMentionedLocation: jest.fn().mockReturnValue(null),
    getLastOrigin: jest.fn().mockReturnValue(null),
    getBestLocationForContext: jest.fn().mockReturnValue('杭州西湖'),
    getCurrentLocation: jest.fn().mockReturnValue(null),
    setLastPoiResults: jest.fn(),
    setLastPoiIndex: jest.fn(),
    setLastPoiKeywords: jest.fn(),
    updateLastSearchedLocation: jest.fn()
  };
}

function makePois(count) {
  return Array.from({ length: count }, (_, i) => ({
    name: `P${i + 1}`,
    address: 'addr',
    distance: (i + 1) * 10,
    location: { longitude: 120, latitude: 30 },
    tel: '',
    type: '餐饮服务'
  }));
}

describe('POISkill 展示前 10 条', () => {
  it('搜索结果 20 条时只展示前 10 条并记录游标、分类与 hasMore', async () => {
    const mcp = {
      geocode: jest.fn().mockResolvedValue({ longitude: 120, latitude: 30 }),
      searchNearby: jest.fn().mockResolvedValue(makePois(20))
    };
    const session = createSession();
    const skill = new POISkill(mcp);

    const result = await skill.execute(
      { center: '杭州西湖', keywords: '美食' },
      session
    );

    expect(result.data.type).toBe('poi');
    expect(result.data.results).toHaveLength(10);
    expect(result.data.category).toBe('food');
    expect(result.data.hasMore).toBe(true);
    expect(session.setLastPoiIndex).toHaveBeenCalledWith(10);
    expect(session.setLastPoiResults).toHaveBeenCalled();
  });

  it('结果不足 10 条时 hasMore 为 false', async () => {
    const mcp = {
      geocode: jest.fn().mockResolvedValue({ longitude: 120, latitude: 30 }),
      searchNearby: jest.fn().mockResolvedValue(makePois(6))
    };
    const session = createSession();
    const skill = new POISkill(mcp);

    const result = await skill.execute(
      { center: '杭州西湖', keywords: '景点' },
      session
    );

    expect(result.data.results).toHaveLength(6);
    expect(result.data.category).toBe('sight');
    expect(result.data.hasMore).toBe(false);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx jest test/skills/POISkill.test.js`
Expected: FAIL（`results` 长度为 5、`category`/`hasMore` 为 `undefined`）。

- [ ] **Step 3: 修改 `src/skills/POISkill.js`**

文件顶部新增常量与引入（放在 `class POISkill {` 之前）：

```js
const { resolveSearchFilter } = require('../services/poiSearch');

const DISPLAY_LIMIT = 10;
```

把 `execute()` 中从 `const displayResults = pois.slice(0, 5);` 到 `return { ... };` 的这段（当前 `:132-157`）：

```js
      const displayResults = pois.slice(0, 5);
      const answer = this.formatPoiAnswer(displayResults, center, keywords);

      session.setLastPoiResults(pois);
      session.setLastPoiIndex(5);
      session.setLastPoiKeywords(keywords);
      session.updateLastSearchedLocation(center);

      return {
        thought: `POISkill: 在${center}附近搜索${keywords}`,
        answer: answer,
        data: {
          type: 'poi',
          center: center,
          keywords: keywords,
          results: displayResults.map(poi => ({
            name: poi.name,
            distance: poi.distance,
            address: poi.address,
            tel: poi.tel,
            type: poi.type,
            lng: poi.location?.longitude,
            lat: poi.location?.latitude
          }))
        }
      };
```

替换为：

```js
      const displayResults = pois.slice(0, DISPLAY_LIMIT);
      const answer = this.formatPoiAnswer(displayResults, center, keywords);
      const { category } = resolveSearchFilter(keywords, 'all');

      session.setLastPoiResults(pois);
      session.setLastPoiIndex(DISPLAY_LIMIT);
      session.setLastPoiKeywords(keywords);
      session.updateLastSearchedLocation(center);

      return {
        thought: `POISkill: 在${center}附近搜索${keywords}`,
        answer: answer,
        data: {
          type: 'poi',
          center: center,
          keywords: keywords,
          category: category,
          hasMore: pois.length > displayResults.length,
          results: displayResults.map(poi => ({
            name: poi.name,
            distance: poi.distance,
            address: poi.address,
            tel: poi.tel,
            type: poi.type,
            lng: poi.location?.longitude,
            lat: poi.location?.latitude
          }))
        }
      };
```

- [ ] **Step 4: 运行测试与回归**

Run: `npx jest test/skills/POISkill.test.js test/skills/SkillManager.test.js test/core`
Expected: 全部 PASS。

- [ ] **Step 5: 提交**

```powershell
git add src/skills/POISkill.js test/skills/POISkill.test.js; git commit -m "feat(poi): POISkill 展示前 10 条并附带分类与 hasMore"
```

---

### Task 5: 前端搜索 API 与 `search` store

**Files:**
- Modify: `web/src/api/client.js`（文件末尾新增 `searchPoi`）
- Create: `web/src/stores/search.js`
- Test: `web/src/stores/__tests__/search.spec.js`

**Interfaces:**
- Consumes: `post(url, body)`（已有）、`useSessionStore()`（`currentLocation/currentLat/currentLng`）。
- Produces（`useSearchStore` 暴露）：
  - 常量导出：`PAGE_SIZE = 25`、`VISIBLE_COUNT = 10`、`CATEGORY_OPTIONS = [{key,label}×5]`
  - 状态：`center, centerLat, centerLng, keyword, category, items, page, pageSize, total, hasMore, loading, error, needCenter`
  - 动作：`initFromQuery(query) => boolean`、`setConditions({ keyword?, category?, center?, lat?, lng? })`、`useCurrentLocation() => boolean`、`buildQuery() => { category, keyword?, center?, lat?: string, lng?: string }`、`search() => Promise<void>`、`loadMore() => Promise<void>`
  - `api/client.js` 新增 `searchPoi(params) => Promise<{ success, data }>`

- [ ] **Step 1: 写失败测试**

创建 `web/src/stores/__tests__/search.spec.js`：

```js
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useSearchStore } from '../search';
import { useSessionStore } from '../session';
import * as api from '../../api/client';

vi.mock('../../api/client', () => ({
  fetchSession: vi.fn(),
  postChat: vi.fn(),
  postUpdateLocation: vi.fn(),
  postReverseGeocode: vi.fn(),
  getIpLocation: vi.fn(),
  searchPoi: vi.fn()
}));

function makeData(overrides = {}) {
  return {
    center: '杭州西湖',
    lat: 30.2,
    lng: 120.1,
    category: 'all',
    keyword: '',
    page: 1,
    pageSize: 25,
    total: 60,
    hasMore: true,
    items: [
      {
        name: 'A',
        distance: 10,
        address: '',
        tel: '',
        type: '',
        lng: 120,
        lat: 30
      }
    ],
    ...overrides
  };
}

describe('search store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it('query 无中心且会话无定位时标记 needCenter 且不发请求', () => {
    const search = useSearchStore();
    const session = useSessionStore();
    session.clearLocation();

    expect(search.initFromQuery({})).toBe(false);
    expect(search.needCenter).toBe(true);
    expect(api.searchPoi).not.toHaveBeenCalled();
  });

  it('无 query 中心时回退到会话定位', () => {
    const search = useSearchStore();
    const session = useSessionStore();
    session.setLocation('广州塔', 23.1, 113.3);

    expect(
      search.initFromQuery({ category: 'food', keyword: '火锅' })
    ).toBe(true);
    expect(search.center).toBe('广州塔');
    expect(search.centerLat).toBe(23.1);
    expect(search.centerLng).toBe(113.3);
    expect(search.buildQuery()).toEqual({
      category: 'food',
      keyword: '火锅',
      center: '广州塔',
      lat: '23.1',
      lng: '113.3'
    });
  });

  it('search 成功后写入结果与分页状态', async () => {
    api.searchPoi.mockResolvedValue({ success: true, data: makeData() });
    const search = useSearchStore();
    search.setConditions({ center: '杭州西湖' });

    await search.search();

    expect(search.items).toHaveLength(1);
    expect(search.total).toBe(60);
    expect(search.hasMore).toBe(true);
    expect(search.page).toBe(1);
    expect(api.searchPoi).toHaveBeenCalledWith({
      category: 'all',
      page: 1,
      pageSize: 25,
      center: '杭州西湖'
    });
  });

  it('loadMore 追加下一页并去重', async () => {
    api.searchPoi
      .mockResolvedValueOnce({ success: true, data: makeData() })
      .mockResolvedValueOnce({
        success: true,
        data: makeData({
          page: 2,
          hasMore: false,
          items: [
            { name: 'A', distance: 10, address: '', tel: '', type: '', lng: 120, lat: 30 },
            { name: 'B', distance: 20, address: '', tel: '', type: '', lng: 120, lat: 30 }
          ]
        })
      });
    const search = useSearchStore();
    search.setConditions({ center: '杭州西湖' });
    await search.search();

    await search.loadMore();

    expect(search.items.map(i => i.name)).toEqual(['A', 'B']);
    expect(search.page).toBe(2);
    expect(search.hasMore).toBe(false);
  });

  it('loading 期间重复 loadMore 不重复请求', async () => {
    let resolveMore;
    api.searchPoi
      .mockResolvedValueOnce({ success: true, data: makeData() })
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            resolveMore = resolve;
          })
      );
    const search = useSearchStore();
    search.setConditions({ center: '杭州西湖' });
    await search.search();

    const first = search.loadMore();
    await search.loadMore();

    expect(api.searchPoi).toHaveBeenCalledTimes(2);
    resolveMore({
      success: true,
      data: makeData({ page: 2, hasMore: false, items: [] })
    });
    await first;
  });

  it('loadMore 失败不递增 page 且保留 hasMore 供重试', async () => {
    api.searchPoi
      .mockResolvedValueOnce({ success: true, data: makeData() })
      .mockRejectedValueOnce(new Error('网络错误'));
    const search = useSearchStore();
    search.setConditions({ center: '杭州西湖' });
    await search.search();

    await search.loadMore();

    expect(search.page).toBe(1);
    expect(search.hasMore).toBe(true);
    expect(search.error).toBe('网络错误');
  });

  it('过期响应被丢弃', async () => {
    let resolveFirst;
    api.searchPoi
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            resolveFirst = resolve;
          })
      )
      .mockResolvedValueOnce({
        success: true,
        data: makeData({
          keyword: '新',
          items: [
            { name: 'NEW', distance: 1, address: '', tel: '', type: '', lng: 1, lat: 1 }
          ]
        })
      });
    const search = useSearchStore();
    search.setConditions({ center: '杭州西湖' });
    const first = search.search();
    search.setConditions({ keyword: '新' });
    await search.search();

    resolveFirst({
      success: true,
      data: makeData({
        items: [
          { name: 'OLD', distance: 2, address: '', tel: '', type: '', lng: 2, lat: 2 }
        ]
      })
    });
    await first;

    expect(search.items.map(i => i.name)).toEqual(['NEW']);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd web; npx vitest run --environment jsdom src/stores/__tests__/search.spec.js`
Expected: FAIL，无法解析 `../search` / `searchPoi`。

- [ ] **Step 3: 在 `web/src/api/client.js` 末尾新增 `searchPoi`**

```js
export function searchPoi(params) {
  return post('/api/poi/search', params);
}
```

- [ ] **Step 4: 实现 `web/src/stores/search.js`**

```js
import { defineStore } from 'pinia';
import { ref } from 'vue';
import { searchPoi } from '../api/client';
import { useSessionStore } from './session';

export const PAGE_SIZE = 25;
export const VISIBLE_COUNT = 10;
export const CATEGORY_OPTIONS = [
  { key: 'all', label: '全部' },
  { key: 'food', label: '美食' },
  { key: 'sight', label: '景点' },
  { key: 'hotel', label: '酒店' },
  { key: 'shopping', label: '购物' }
];

const LOCATION_PLACEHOLDERS = [
  '点击定位',
  '正在定位...',
  '浏览器不支持定位',
  '定位失败，请手动输入'
];

function toCoord(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function poiKey(poi) {
  return `${poi.name}|${poi.lng}|${poi.lat}`;
}

export const useSearchStore = defineStore('search', () => {
  const center = ref('');
  const centerLat = ref(null);
  const centerLng = ref(null);
  const keyword = ref('');
  const category = ref('all');
  const items = ref([]);
  const page = ref(0);
  const pageSize = ref(PAGE_SIZE);
  const total = ref(0);
  const hasMore = ref(false);
  const loading = ref(false);
  const error = ref('');
  const needCenter = ref(false);
  let requestSeq = 0;

  function refreshNeedCenter() {
    needCenter.value =
      !center.value && (centerLat.value === null || centerLng.value === null);
  }

  function applyCenterFromSession() {
    const session = useSessionStore();
    const location = String(session.currentLocation || '').trim();
    const validLocation =
      location && !LOCATION_PLACEHOLDERS.includes(location) ? location : '';
    const lat = toCoord(session.currentLat);
    const lng = toCoord(session.currentLng);
    center.value =
      validLocation ||
      (lat !== null && lng !== null
        ? `${lat.toFixed(4)}, ${lng.toFixed(4)}`
        : '');
    centerLat.value = lat;
    centerLng.value = lng;
  }

  function initFromQuery(query = {}) {
    const rawKeyword =
      typeof query.keyword === 'string' ? query.keyword.trim() : '';
    const rawCategory =
      typeof query.category === 'string' ? query.category : 'all';
    keyword.value = rawKeyword;
    category.value = CATEGORY_OPTIONS.some(o => o.key === rawCategory)
      ? rawCategory
      : 'all';

    const qLat = toCoord(query.lat);
    const qLng = toCoord(query.lng);
    const queryCenter =
      typeof query.center === 'string' ? query.center.trim() : '';
    if (queryCenter || (qLat !== null && qLng !== null)) {
      if (queryCenter) {
        center.value = queryCenter;
        centerLat.value = qLat;
        centerLng.value = qLng;
      } else {
        center.value = `${qLat.toFixed(4)}, ${qLng.toFixed(4)}`;
        centerLat.value = qLat;
        centerLng.value = qLng;
      }
    } else {
      applyCenterFromSession();
    }
    refreshNeedCenter();
    return !needCenter.value;
  }

  function setConditions(partial = {}) {
    if (partial.keyword !== undefined) {
      keyword.value = String(partial.keyword || '').trim();
    }
    if (partial.category !== undefined) {
      const next = String(partial.category || 'all');
      category.value = CATEGORY_OPTIONS.some(o => o.key === next)
        ? next
        : 'all';
    }
    if (partial.center !== undefined || partial.lat !== undefined || partial.lng !== undefined) {
      if (partial.center !== undefined) {
        center.value = String(partial.center || '').trim();
      }
      centerLat.value = toCoord(partial.lat);
      centerLng.value = toCoord(partial.lng);
    }
    refreshNeedCenter();
  }

  function useCurrentLocation() {
    applyCenterFromSession();
    refreshNeedCenter();
    return !needCenter.value;
  }

  function buildQuery() {
    const query = { category: category.value };
    if (keyword.value) {
      query.keyword = keyword.value;
    }
    if (center.value) {
      query.center = center.value;
    }
    if (centerLat.value !== null && centerLng.value !== null) {
      query.lat = String(centerLat.value);
      query.lng = String(centerLng.value);
    }
    return query;
  }

  function buildPayload(targetPage) {
    const payload = {
      category: category.value,
      page: targetPage,
      pageSize: pageSize.value
    };
    if (keyword.value) {
      payload.keyword = keyword.value;
    }
    if (centerLat.value !== null && centerLng.value !== null) {
      payload.lat = centerLat.value;
      payload.lng = centerLng.value;
    }
    if (center.value) {
      payload.center = center.value;
    }
    return payload;
  }

  async function search() {
    if (needCenter.value) {
      return;
    }
    const seq = ++requestSeq;
    loading.value = true;
    error.value = '';
    try {
      const response = await searchPoi(buildPayload(1));
      if (seq !== requestSeq) {
        return;
      }
      const data = response && response.data;
      if (!data) {
        throw new Error('搜索无响应');
      }
      items.value = Array.isArray(data.items) ? data.items : [];
      page.value = 1;
      total.value = Number.isFinite(data.total)
        ? data.total
        : items.value.length;
      hasMore.value = Boolean(data.hasMore);
      if (data.center) {
        center.value = data.center;
      }
      if (typeof data.lat === 'number' && typeof data.lng === 'number') {
        centerLat.value = data.lat;
        centerLng.value = data.lng;
      }
      refreshNeedCenter();
    } catch (err) {
      if (seq !== requestSeq) {
        return;
      }
      items.value = [];
      page.value = 0;
      total.value = 0;
      hasMore.value = false;
      error.value = (err && err.message) || '搜索失败';
    } finally {
      if (seq === requestSeq) {
        loading.value = false;
      }
    }
  }

  async function loadMore() {
    if (loading.value || !hasMore.value) {
      return;
    }
    const seq = ++requestSeq;
    loading.value = true;
    error.value = '';
    try {
      const nextPage = page.value + 1;
      const response = await searchPoi(buildPayload(nextPage));
      if (seq !== requestSeq) {
        return;
      }
      const data = response && response.data;
      if (!data) {
        throw new Error('搜索无响应');
      }
      const seen = new Set(items.value.map(poiKey));
      const fresh = (data.items || []).filter(item => {
        const key = poiKey(item);
        if (seen.has(key)) {
          return false;
        }
        seen.add(key);
        return true;
      });
      items.value = items.value.concat(fresh);
      page.value = nextPage;
      if (Number.isFinite(data.total)) {
        total.value = data.total;
      }
      hasMore.value = Boolean(data.hasMore) && fresh.length > 0;
    } catch (err) {
      if (seq !== requestSeq) {
        return;
      }
      error.value = (err && err.message) || '加载更多失败';
    } finally {
      if (seq === requestSeq) {
        loading.value = false;
      }
    }
  }

  return {
    center,
    centerLat,
    centerLng,
    keyword,
    category,
    items,
    page,
    pageSize,
    total,
    hasMore,
    loading,
    error,
    needCenter,
    initFromQuery,
    setConditions,
    useCurrentLocation,
    buildQuery,
    search,
    loadMore
  };
});
```

- [ ] **Step 5: 运行测试确认通过**

Run: `cd web; npx vitest run --environment jsdom src/stores/__tests__/search.spec.js src/stores/__tests__/chat.spec.js`
Expected: 全部 PASS。

- [ ] **Step 6: 提交**

```powershell
git add web/src/api/client.js web/src/stores/search.js web/src/stores/__tests__/search.spec.js; git commit -m "feat(web): 新增 POI 搜索 store 与 searchPoi 接口封装"
```

---

### Task 6: `PoiListItem` 抽取与 `PoiCard` 改造

**Files:**
- Create: `web/src/components/PoiListItem.vue`
- Modify: `web/src/components/PoiCard.vue`（整体替换）
- Test: `web/src/components/__tests__/PoiCard.spec.js`

**Interfaces:**
- Consumes: `utils/actions.js` 的 `navigateTo(lng, lat, name)`、`callPhone(tel)`；`stores/ui.js` 的 `showToast`；`vue-router` 的 `useRouter().push`。
- Produces:
  - `PoiListItem.vue`：props `poi: { name, distance, address?, tel?, type?, lng?, lat? }`，渲染 `.poi-card` 与「导航 / 呼叫 / 收藏」。
  - `PoiCard.vue`：props `data: { center, keywords, category?, hasMore?, results[] }`；最多渲染前 10 条；当 `results.length > 0 && data.hasMore !== false` 时显示 `.poi-more-button`，点击 `router.push({ path: '/search/more', query: { center, keyword: keywords || '', category: category || 'all' } })`。

- [ ] **Step 1: 写失败测试**

创建 `web/src/components/__tests__/PoiCard.spec.js`：

```js
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

const mocks = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push })
}));

import PoiCard from '../PoiCard.vue';

function makePois(count) {
  return Array.from({ length: count }, (_, i) => ({
    name: `P${i + 1}`,
    distance: (i + 1) * 10,
    address: 'addr',
    tel: '',
    type: '',
    lng: 120,
    lat: 30
  }));
}

describe('PoiCard', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mocks.push.mockReset();
  });

  it('最多渲染前 10 条并显示查看更多按钮', async () => {
    const wrapper = mount(PoiCard, {
      props: {
        data: {
          center: '西湖',
          keywords: '美食',
          category: 'food',
          hasMore: true,
          results: makePois(15)
        }
      }
    });

    expect(wrapper.findAll('.poi-card')).toHaveLength(10);
    const btn = wrapper.find('.poi-more-button');
    expect(btn.exists()).toBe(true);
    await btn.trigger('click');
    expect(mocks.push).toHaveBeenCalledWith({
      path: '/search/more',
      query: { center: '西湖', keyword: '美食', category: 'food' }
    });
  });

  it('hasMore 为 false 时不显示查看更多按钮', () => {
    const wrapper = mount(PoiCard, {
      props: {
        data: {
          center: '西湖',
          keywords: '美食',
          category: 'food',
          hasMore: false,
          results: makePois(6)
        }
      }
    });

    expect(wrapper.findAll('.poi-card')).toHaveLength(6);
    expect(wrapper.find('.poi-more-button').exists()).toBe(false);
  });

  it('无结果时不显示查看更多按钮', () => {
    const wrapper = mount(PoiCard, {
      props: { data: { center: '西湖', keywords: '美食', results: [] } }
    });

    expect(wrapper.find('.poi-more-button').exists()).toBe(false);
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd web; npx vitest run --environment jsdom src/components/__tests__/PoiCard.spec.js`
Expected: FAIL（`.poi-more-button` 不存在）。

- [ ] **Step 3: 创建 `web/src/components/PoiListItem.vue`**

```vue
<template>
  <div class="poi-card">
    <div class="poi-header">
      <span class="poi-name">{{ poiIcon(poi.type) }} {{ poi.name }}</span>
      <span class="distance-badge">📍 {{ poi.distance }}米</span>
    </div>

    <div v-if="poi.address" class="poi-info">
      <span class="info-label">📍 地址：</span>
      <span class="info-value">{{ poi.address }}</span>
    </div>
    <div v-if="poi.tel" class="poi-info">
      <span class="info-label">📞 电话：</span>
      <span class="info-value">{{ poi.tel }}</span>
    </div>
    <div v-if="poi.type" class="poi-info">
      <span class="info-label">🏷️ 类型：</span>
      <span class="info-value">{{ poi.type }}</span>
    </div>

    <div class="poi-actions">
      <button class="action-button" @click="navigateTo(poi.lng, poi.lat, poi.name)">
        <span>🗺️</span> 导航
      </button>
      <button class="action-button" @click="callPhone(poi.tel)">📞 呼叫</button>
      <button class="action-button" @click="favorite(poi.name)">❤️ 收藏</button>
    </div>
  </div>
</template>

<script setup>
import { navigateTo, callPhone } from '../utils/actions';
import { useUiStore } from '../stores/ui';

defineProps({
  poi: { type: Object, required: true }
});

const ui = useUiStore();

const ICONS = {
  餐厅: '🍔',
  酒店: '🏨',
  景点: '⛰️',
  咖啡馆: '☕',
  商场: '🛍️',
  医院: '🏥',
  银行: '🏦',
  学校: '🏫'
};

function poiIcon(type) {
  const text = String(type || '');
  const matched = Object.keys(ICONS).find(key => text.includes(key));
  return matched ? ICONS[matched] : '📍';
}

function favorite(name) {
  ui.showToast('已收藏 ' + name, 'success');
}
</script>
```

- [ ] **Step 4: 重写 `web/src/components/PoiCard.vue`**

```vue
<template>
  <div class="assistant-message">
    <div class="message-content">
      <h4>在 {{ data.center }} 附近找到以下 {{ data.keywords }}：</h4>

      <PoiListItem v-for="(poi, index) in results" :key="index" :poi="poi" />

      <button v-if="hasMoreEntry" class="poi-more-button" @click="goMore">
        查看更多 →
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import PoiListItem from './PoiListItem.vue';

const props = defineProps({
  data: { type: Object, default: () => ({}) }
});

const router = useRouter();

const results = computed(() => (props.data.results || []).slice(0, 10));
const hasMoreEntry = computed(
  () => results.value.length > 0 && props.data.hasMore !== false
);

function goMore() {
  router.push({
    path: '/search/more',
    query: {
      center: props.data.center || '',
      keyword: props.data.keywords || '',
      category: props.data.category || 'all'
    }
  });
}
</script>
```

- [ ] **Step 5: 运行测试确认通过**

Run: `cd web; npx vitest run --environment jsdom src/components/__tests__/PoiCard.spec.js src/components/__tests__/TextMessage.spec.js`
Expected: 全部 PASS。

- [ ] **Step 6: 提交**

```powershell
git add web/src/components/PoiListItem.vue web/src/components/PoiCard.vue web/src/components/__tests__/PoiCard.spec.js; git commit -m "feat(web): 抽取 PoiListItem 并为聊天 POI 卡片增加查看更多跳转"
```

---

### Task 7: 搜索页组件 `SearchBar` / `SearchView` / `SearchMoreView` 与样式

**Files:**
- Modify: `web/package.json`（新增 `vue-router` 依赖，通过 `npm install` 写入 lock）
- Create: `web/src/components/SearchBar.vue`
- Create: `web/src/views/SearchView.vue`
- Create: `web/src/views/SearchMoreView.vue`
- Modify: `web/src/assets/theme.css`（文件末尾追加样式）
- Test: `web/src/views/__tests__/SearchView.spec.js`、`web/src/views/__tests__/SearchMoreView.spec.js`

**Interfaces:**
- Consumes: `useSearchStore`、`CATEGORY_OPTIONS`、`VISIBLE_COUNT`（Task 5）；`PoiListItem`（Task 6）；`vue-router` 的 `useRoute/useRouter`。
- Produces:
  - `SearchBar.vue`：props `keyword: String`、`category: String`、`center: String`；emits `search(keyword)`、`select-category(key)`、`change-center({ name })`、`use-location()`；内部含 `.search-input`、`.search-category-tab(.active)`、`.search-center-row`、`.search-center-input`。
  - `SearchView.vue`：`.search-container`、`.search-result-list`、`.poi-more-button`（`查看更多（共 N 条）→` 跳 `/search/more`）、`.search-empty`。
  - `SearchMoreView.vue`：渲染全部 `items`，`.search-sentinel` 挂 `IntersectionObserver` 触底调 `loadMore()`，`hasMore=false` 时显示「没有更多了」，不支持 observer 时回退 `.search-link-button`「加载更多」。

- [ ] **Step 1: 安装 vue-router**

Run: `npm install vue-router@4 --prefix web`
Expected: `web/package.json` 的 `dependencies` 出现 `"vue-router": "^4.x"`，`web/package-lock.json` 更新。

- [ ] **Step 2: 写失败测试（SearchView）**

创建 `web/src/views/__tests__/SearchView.spec.js`：

```js
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  back: vi.fn(),
  query: {}
}));

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mocks.query }),
  useRouter: () => ({
    replace: mocks.replace,
    push: mocks.push,
    back: mocks.back
  })
}));

vi.mock('../../api/client', () => ({
  fetchSession: vi.fn(),
  postChat: vi.fn(),
  postUpdateLocation: vi.fn(),
  postReverseGeocode: vi.fn(),
  getIpLocation: vi.fn(),
  searchPoi: vi.fn()
}));

import SearchView from '../SearchView.vue';
import * as api from '../../api/client';

function makeItems(count) {
  return Array.from({ length: count }, (_, i) => ({
    name: `P${i + 1}`,
    distance: (i + 1) * 10,
    address: '',
    tel: '',
    type: '',
    lng: 120,
    lat: 30
  }));
}

describe('SearchView', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    sessionStorage.clear();
    vi.clearAllMocks();
    mocks.query = { center: '西湖', category: 'all' };
  });

  it('只渲染前 10 条并显示查看更多按钮，点击跳转 /search/more', async () => {
    api.searchPoi.mockResolvedValue({
      success: true,
      data: {
        center: '西湖',
        lat: 30,
        lng: 120,
        category: 'all',
        keyword: '',
        page: 1,
        pageSize: 25,
        total: 60,
        hasMore: true,
        items: makeItems(25)
      }
    });

    const wrapper = mount(SearchView);
    await flushPromises();

    expect(wrapper.findAll('.poi-card')).toHaveLength(10);
    const more = wrapper.find('.poi-more-button');
    expect(more.exists()).toBe(true);
    await more.trigger('click');
    expect(mocks.push).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/search/more' })
    );
  });

  it('总数不超过 10 时不显示查看更多', async () => {
    api.searchPoi.mockResolvedValue({
      success: true,
      data: {
        center: '西湖',
        lat: 30,
        lng: 120,
        category: 'all',
        keyword: '',
        page: 1,
        pageSize: 25,
        total: 6,
        hasMore: false,
        items: makeItems(6)
      }
    });

    const wrapper = mount(SearchView);
    await flushPromises();

    expect(wrapper.findAll('.poi-card')).toHaveLength(6);
    expect(wrapper.find('.poi-more-button').exists()).toBe(false);
  });
});
```

- [ ] **Step 3: 写失败测试（SearchMoreView）**

创建 `web/src/views/__tests__/SearchMoreView.spec.js`：

```js
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  back: vi.fn(),
  query: {}
}));

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mocks.query }),
  useRouter: () => ({
    replace: mocks.replace,
    push: mocks.push,
    back: mocks.back
  })
}));

vi.mock('../../api/client', () => ({
  fetchSession: vi.fn(),
  postChat: vi.fn(),
  postUpdateLocation: vi.fn(),
  postReverseGeocode: vi.fn(),
  getIpLocation: vi.fn(),
  searchPoi: vi.fn()
}));

import SearchMoreView from '../SearchMoreView.vue';
import * as api from '../../api/client';

let observerCallback = null;

class MockIntersectionObserver {
  constructor(callback) {
    observerCallback = callback;
  }
  observe() {}
  disconnect() {}
}

function makeItems(start, count) {
  return Array.from({ length: count }, (_, i) => ({
    name: `P${start + i}`,
    distance: (start + i) * 10,
    address: '',
    tel: '',
    type: '',
    lng: 120,
    lat: 30
  }));
}

describe('SearchMoreView', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    sessionStorage.clear();
    vi.clearAllMocks();
    observerCallback = null;
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    mocks.query = { center: '西湖', category: 'all' };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('触底时自动加载下一页并在没有更多时提示', async () => {
    api.searchPoi
      .mockResolvedValueOnce({
        success: true,
        data: {
          center: '西湖',
          lat: 30,
          lng: 120,
          category: 'all',
          keyword: '',
          page: 1,
          pageSize: 25,
          total: 30,
          hasMore: true,
          items: makeItems(1, 25)
        }
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          center: '西湖',
          lat: 30,
          lng: 120,
          category: 'all',
          keyword: '',
          page: 2,
          pageSize: 25,
          total: 30,
          hasMore: false,
          items: makeItems(26, 5)
        }
      });

    const wrapper = mount(SearchMoreView);
    await flushPromises();

    expect(wrapper.findAll('.poi-card')).toHaveLength(25);
    expect(typeof observerCallback).toBe('function');

    observerCallback([{ isIntersecting: true }]);
    await flushPromises();

    expect(wrapper.findAll('.poi-card')).toHaveLength(30);
    expect(wrapper.text()).toContain('没有更多了');
  });
});
```

- [ ] **Step 4: 运行测试确认失败**

Run: `cd web; npx vitest run --environment jsdom src/views/__tests__/SearchView.spec.js src/views/__tests__/SearchMoreView.spec.js`
Expected: FAIL，无法解析 `../SearchView.vue` / `../SearchMoreView.vue`。

- [ ] **Step 5: 实现 `web/src/components/SearchBar.vue`**

```vue
<template>
  <div class="search-bar">
    <div class="search-input-row">
      <input
        v-model="draftKeyword"
        class="search-input"
        type="search"
        placeholder="搜索美食、景点、酒店…"
        @keyup.enter="emitSearch"
      />
      <button class="search-submit" @click="emitSearch">搜索</button>
    </div>

    <div class="search-category-tabs">
      <button
        v-for="item in categories"
        :key="item.key"
        class="search-category-tab"
        :class="{ active: item.key === category }"
        @click="$emit('select-category', item.key)"
      >
        {{ item.label }}
      </button>
    </div>

    <div class="search-center-row">
      <template v-if="!editing">
        <span>当前范围：{{ center || '未定位' }}</span>
        <button class="search-link-button" @click="startEdit">修改</button>
        <button class="search-link-button" @click="$emit('use-location')">
          使用当前定位
        </button>
      </template>
      <template v-else>
        <input
          v-model="draftCenter"
          class="search-center-input"
          type="text"
          placeholder="输入地点名称"
          @keyup.enter="commitCenter"
        />
        <button class="search-link-button" @click="commitCenter">确定</button>
        <button class="search-link-button" @click="editing = false">取消</button>
      </template>
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import { CATEGORY_OPTIONS } from '../stores/search';

const props = defineProps({
  keyword: { type: String, default: '' },
  category: { type: String, default: 'all' },
  center: { type: String, default: '' }
});

const emit = defineEmits([
  'search',
  'select-category',
  'change-center',
  'use-location'
]);

const categories = CATEGORY_OPTIONS;
const draftKeyword = ref(props.keyword);
const draftCenter = ref('');
const editing = ref(false);

watch(
  () => props.keyword,
  value => {
    draftKeyword.value = value;
  }
);

function emitSearch() {
  emit('search', draftKeyword.value.trim());
}

function startEdit() {
  draftCenter.value = props.center || '';
  editing.value = true;
}

function commitCenter() {
  const value = draftCenter.value.trim();
  editing.value = false;
  if (value) {
    emit('change-center', { name: value });
  }
}
</script>
```

- [ ] **Step 6: 实现 `web/src/views/SearchView.vue`**

```vue
<template>
  <div class="main-content">
    <div class="search-container">
      <div class="search-topbar">
        <button class="search-back-button" @click="goBack">← 返回聊天</button>
      </div>

      <SearchBar
        :keyword="search.keyword"
        :category="search.category"
        :center="search.center"
        @search="onKeyword"
        @select-category="onCategory"
        @change-center="onCenter"
        @use-location="onUseLocation"
      />

      <div v-if="search.needCenter" class="search-empty">
        请先输入搜索地点，或点击「使用当前定位」。
      </div>
      <div v-else-if="search.loading && search.items.length === 0" class="search-empty">
        搜索中…
      </div>
      <div v-else-if="search.error && search.items.length === 0" class="search-empty">
        <span>{{ search.error }}</span>
        <button class="search-link-button" @click="runSearch">重试</button>
      </div>
      <div v-else-if="visibleItems.length === 0" class="search-empty">
        未找到相关地点，试试其他关键词或分类。
      </div>
      <template v-else>
        <div class="search-result-summary">共找到 {{ search.total }} 个地点</div>
        <div class="search-result-list">
          <PoiListItem
            v-for="(poi, index) in visibleItems"
            :key="`${poi.name}_${index}`"
            :poi="poi"
          />
        </div>
        <button v-if="showMoreButton" class="poi-more-button" @click="goMore">
          查看更多（共 {{ search.total }} 条）→
        </button>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import SearchBar from '../components/SearchBar.vue';
import PoiListItem from '../components/PoiListItem.vue';
import { useSearchStore, VISIBLE_COUNT } from '../stores/search';
import { useUiStore } from '../stores/ui';

const route = useRoute();
const router = useRouter();
const search = useSearchStore();
const ui = useUiStore();

const visibleItems = computed(() => search.items.slice(0, VISIBLE_COUNT));
const showMoreButton = computed(
  () =>
    search.items.length > 0 &&
    (search.total > VISIBLE_COUNT || search.hasMore)
);

const QUERY_KEYS = ['keyword', 'category', 'center', 'lat', 'lng'];

function syncUrl() {
  const next = search.buildQuery();
  const same = QUERY_KEYS.every(
    key => String(next[key] ?? '') === String(route.query[key] ?? '')
  );
  if (!same) {
    router.replace({ path: '/search', query: next });
  }
}

async function runSearch() {
  await search.search();
  syncUrl();
}

function onKeyword(value) {
  search.setConditions({ keyword: value });
  runSearch();
}

function onCategory(key) {
  search.setConditions({ category: key });
  runSearch();
}

function onCenter(payload) {
  search.setConditions({ center: payload.name, lat: null, lng: null });
  runSearch();
}

function onUseLocation() {
  if (search.useCurrentLocation()) {
    runSearch();
  } else {
    ui.showToast('暂无可用的当前定位，请手动输入地点', 'warning');
  }
}

function goMore() {
  router.push({ path: '/search/more', query: search.buildQuery() });
}

function goBack() {
  if (window.history.length > 1) {
    router.back();
  } else {
    router.push('/');
  }
}

onMounted(() => {
  if (search.initFromQuery(route.query)) {
    runSearch();
  }
});
</script>
```

- [ ] **Step 7: 实现 `web/src/views/SearchMoreView.vue`**

```vue
<template>
  <div class="main-content">
    <div class="search-container">
      <div class="search-topbar">
        <button class="search-back-button" @click="goBack">← 返回</button>
      </div>

      <SearchBar
        :keyword="search.keyword"
        :category="search.category"
        :center="search.center"
        @search="onKeyword"
        @select-category="onCategory"
        @change-center="onCenter"
        @use-location="onUseLocation"
      />

      <div v-if="search.needCenter" class="search-empty">
        请先输入搜索地点，或点击「使用当前定位」。
      </div>
      <div v-else-if="search.loading && search.items.length === 0" class="search-empty">
        搜索中…
      </div>
      <div v-else-if="search.error && search.items.length === 0" class="search-empty">
        <span>{{ search.error }}</span>
        <button class="search-link-button" @click="search.search()">重试</button>
      </div>
      <div v-else-if="search.items.length === 0" class="search-empty">
        未找到相关地点，试试其他关键词或分类。
      </div>
      <template v-else>
        <div class="search-result-summary">共找到 {{ search.total }} 个地点</div>
        <div class="search-result-list">
          <PoiListItem
            v-for="(poi, index) in search.items"
            :key="`${poi.name}_${index}`"
            :poi="poi"
          />
        </div>
        <div ref="sentinel" class="search-sentinel">
          <span v-if="search.loading">加载中…</span>
          <span v-else-if="search.error">
            {{ search.error }}
            <button class="search-link-button" @click="search.loadMore()">重试</button>
          </span>
          <span v-else-if="!search.hasMore">没有更多了</span>
          <button
            v-else-if="!supportsObserver"
            class="search-link-button"
            @click="search.loadMore()"
          >
            加载更多
          </button>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import SearchBar from '../components/SearchBar.vue';
import PoiListItem from '../components/PoiListItem.vue';
import { useSearchStore } from '../stores/search';

const route = useRoute();
const router = useRouter();
const search = useSearchStore();
const sentinel = ref(null);
const supportsObserver = typeof IntersectionObserver !== 'undefined';
let observer = null;

function observeSentinel(element) {
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  if (!element || !supportsObserver) {
    return;
  }
  observer = new IntersectionObserver(
    entries => {
      const entry = entries[0];
      if (entry && entry.isIntersecting && search.hasMore && !search.loading) {
        search.loadMore();
      }
    },
    { rootMargin: '200px' }
  );
  observer.observe(element);
}

watch(sentinel, element => {
  observeSentinel(element);
});

function goBackToSearch() {
  router.replace({ path: '/search', query: search.buildQuery() });
}

function onKeyword(value) {
  search.setConditions({ keyword: value });
  goBackToSearch();
}

function onCategory(key) {
  search.setConditions({ category: key });
  goBackToSearch();
}

function onCenter(payload) {
  search.setConditions({ center: payload.name, lat: null, lng: null });
  goBackToSearch();
}

function onUseLocation() {
  if (search.useCurrentLocation()) {
    goBackToSearch();
  }
}

function goBack() {
  if (window.history.length > 1) {
    router.back();
  } else {
    router.push('/search');
  }
}

onMounted(async () => {
  if (search.initFromQuery(route.query)) {
    await search.search();
  }
});

onBeforeUnmount(() => {
  if (observer) {
    observer.disconnect();
    observer = null;
  }
});
</script>
```

说明：`SearchMoreView` 内切换关键词/分类/范围时只更新 store 条件并 `router.replace('/search')`，由 `SearchView` 挂载后统一重新搜索，避免重复请求。

- [ ] **Step 8: 在 `web/src/assets/theme.css` 末尾追加样式**

```css
/* ===== 附近搜索 ===== */
.nearby-search-button {
    background: var(--input-bg);
    color: var(--text-color);
    border: 1px solid var(--border-color);
}

.nearby-search-button:hover {
    border-color: var(--primary-color);
    color: var(--primary-color);
}

.sidebar.collapsed .nearby-search-button::before {
    content: '🔍';
}

.header-search {
    display: flex;
    gap: 8px;
    margin-top: 10px;
}

.header-search-input {
    flex: 1;
    min-width: 0;
    padding: 8px 12px;
    border: none;
    border-radius: 8px;
    font-size: 14px;
    color: var(--text-color);
    background: var(--card-color);
}

.header-search-button {
    padding: 8px 14px;
    border: none;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.25);
    color: #fff;
    font-size: 14px;
    cursor: pointer;
}

.search-container {
    flex: 1;
    width: 100%;
    max-width: 960px;
    margin: 0 auto;
    padding: 20px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 15px;
}

.search-topbar {
    display: flex;
    align-items: center;
    gap: 10px;
}

.search-back-button {
    background: var(--card-color);
    border: 1px solid var(--border-color);
    border-radius: 8px;
    padding: 8px 14px;
    font-size: 14px;
    color: var(--text-color);
    cursor: pointer;
}

.search-bar {
    background: var(--card-color);
    border: 1px solid var(--border-color);
    border-radius: 12px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.search-input-row {
    display: flex;
    gap: 8px;
}

.search-input {
    flex: 1;
    min-width: 0;
    padding: 10px 14px;
    border: 1px solid var(--border-color);
    border-radius: 8px;
    background: var(--input-bg);
    color: var(--text-color);
    font-size: 15px;
}

.search-submit {
    padding: 10px 18px;
    border: none;
    border-radius: 8px;
    background: var(--primary-color);
    color: #fff;
    font-size: 15px;
    cursor: pointer;
}

.search-category-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.search-category-tab {
    padding: 6px 14px;
    border-radius: 16px;
    border: 1px solid var(--border-color);
    background: var(--input-bg);
    color: var(--text-color);
    font-size: 14px;
    cursor: pointer;
}

.search-category-tab.active {
    background: var(--primary-color);
    border-color: var(--primary-color);
    color: #fff;
}

.search-center-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 13px;
    color: var(--text-secondary);
}

.search-center-input {
    flex: 1;
    min-width: 160px;
    padding: 6px 10px;
    border: 1px solid var(--border-color);
    border-radius: 8px;
    background: var(--input-bg);
    color: var(--text-color);
    font-size: 14px;
}

.search-link-button {
    background: none;
    border: none;
    padding: 0;
    color: var(--primary-color);
    font-size: 13px;
    cursor: pointer;
}

.search-result-summary {
    font-size: 13px;
    color: var(--text-secondary);
}

.search-result-list {
    display: flex;
    flex-direction: column;
}

.search-empty {
    background: var(--card-color);
    border: 1px dashed var(--border-color);
    border-radius: 12px;
    padding: 32px 16px;
    text-align: center;
    color: var(--text-secondary);
    font-size: 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: center;
}

.poi-more-button {
    margin-top: 10px;
    width: 100%;
    padding: 12px;
    border-radius: 10px;
    border: 1px solid var(--primary-color);
    background: var(--card-color);
    color: var(--primary-color);
    font-size: 15px;
    cursor: pointer;
}

.poi-more-button:hover {
    background: var(--primary-color);
    color: #fff;
}

.search-sentinel {
    padding: 20px 0;
    text-align: center;
    color: var(--text-secondary);
    font-size: 13px;
}
```

- [ ] **Step 9: 运行测试确认通过**

Run: `cd web; npx vitest run --environment jsdom src/views/__tests__/SearchView.spec.js src/views/__tests__/SearchMoreView.spec.js src/components/__tests__/PoiCard.spec.js`
Expected: 全部 PASS。

- [ ] **Step 10: 提交**

```powershell
git add web/package.json web/package-lock.json web/src/components/SearchBar.vue web/src/views/SearchView.vue web/src/views/SearchMoreView.vue web/src/assets/theme.css web/src/views/__tests__/SearchView.spec.js web/src/views/__tests__/SearchMoreView.spec.js; git commit -m "feat(web): 新增搜索页、完整结果页与搜索栏组件"
```

---

### Task 8: 路由接入、聊天页迁移与入口按钮

**Files:**
- Create: `web/src/router.js`
- Modify: `web/src/main.js`
- Create: `web/src/views/ChatView.vue`
- Modify: `web/src/App.vue`（整体替换）
- Modify: `web/src/components/Sidebar.vue`
- Modify: `web/src/components/ChatHeader.vue`
- Test: `web/src/components/__tests__/ChatHeader.spec.js`、`web/src/components/__tests__/Sidebar.spec.js`

**Interfaces:**
- Consumes: `ChatView`（迁移自旧 `App.vue`）、`SearchView`（Task 7）、`SearchMoreView`（Task 7）、`stores/session|chat|ui`、`api/client` 的 `getIpLocation`。
- Produces: 路由表 `{ path: '/', name: 'chat', component: ChatView }`、`{ path: '/search', name: 'search', component: SearchView }`、`{ path: '/search/more', name: 'search-more', component: SearchMoreView }`；`Sidebar` 的 `.nearby-search-button` 点击 `router.push('/search')`；`ChatHeader` 的 `.header-search-input` 回车 / `.header-search-button` 点击 `router.push({ path: '/search', query: { keyword } })`（空关键词不带 query）。

- [ ] **Step 1: 写失败测试**

创建 `web/src/components/__tests__/ChatHeader.spec.js`：

```js
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

const mocks = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push })
}));

import ChatHeader from '../ChatHeader.vue';

describe('ChatHeader 搜索入口', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mocks.push.mockReset();
  });

  it('输入关键词回车跳转 /search 并携带 keyword', async () => {
    const wrapper = mount(ChatHeader);
    const input = wrapper.find('.header-search-input');
    await input.setValue('火锅');
    await input.trigger('keyup.enter');
    expect(mocks.push).toHaveBeenCalledWith({
      path: '/search',
      query: { keyword: '火锅' }
    });
  });

  it('空关键词点击搜索跳转 /search 不带 query', async () => {
    const wrapper = mount(ChatHeader);
    await wrapper.find('.header-search-button').trigger('click');
    expect(mocks.push).toHaveBeenCalledWith({ path: '/search' });
  });
});
```

创建 `web/src/components/__tests__/Sidebar.spec.js`：

```js
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

const mocks = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push }),
  RouterLink: { template: '<a><slot /></a>' }
}));

import Sidebar from '../Sidebar.vue';

describe('Sidebar 附近搜索入口', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    sessionStorage.clear();
    localStorage.clear();
    mocks.push.mockReset();
  });

  it('点击附近搜索跳转 /search', async () => {
    const wrapper = mount(Sidebar);
    const btn = wrapper.find('.nearby-search-button');
    expect(btn.exists()).toBe(true);
    await btn.trigger('click');
    expect(mocks.push).toHaveBeenCalledWith('/search');
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd web; npx vitest run --environment jsdom src/components/__tests__/ChatHeader.spec.js src/components/__tests__/Sidebar.spec.js`
Expected: FAIL（找不到 `.header-search-input` / `.nearby-search-button`）。

- [ ] **Step 3: 创建 `web/src/views/ChatView.vue`（从旧 `App.vue` 迁入）**

```vue
<template>
  <Sidebar @select-session="onSelectSession" @new-session="onNewSession" />
  <div class="main-content">
    <div class="chat-container">
      <ChatHeader />
      <ChatMessages />
      <ChatInput @reset="onNewSession" />
    </div>
  </div>
</template>

<script setup>
import { onMounted } from 'vue';
import Sidebar from '../components/Sidebar.vue';
import ChatHeader from '../components/ChatHeader.vue';
import ChatMessages from '../components/ChatMessages.vue';
import ChatInput from '../components/ChatInput.vue';
import { useSessionStore } from '../stores/session';
import { useChatStore } from '../stores/chat';
import { useUiStore } from '../stores/ui';
import { getIpLocation } from '../api/client';

const session = useSessionStore();
const chat = useChatStore();
const ui = useUiStore();

const PLACEHOLDERS = [
  '点击定位',
  '正在定位...',
  '浏览器不支持定位',
  '定位失败，请手动输入'
];

function syncLoadedLocation() {
  if (PLACEHOLDERS.includes(session.currentLocation)) {
    return Promise.resolve();
  }
  return session.updateLocation(
    session.currentLocation,
    session.currentLat,
    session.currentLng
  );
}

async function onSelectSession(id) {
  const found = session.loadSession(id);
  if (found) {
    chat.loadMessages(found.messages);
    ui.showToast('会话已加载', 'success');
    await syncLoadedLocation();
  }
}

async function onNewSession() {
  chat.clearChat();
  await session.ensureSessionId(true);
  session.clearLocation();
  session.saveCurrentSession(chat.messages);
  ui.showToast('新会话已创建', 'success');
}

onMounted(async () => {
  const recent = session.loadMostRecentSession();
  if (recent) {
    chat.loadMessages(recent.messages);
    await syncLoadedLocation();
    return;
  }
  await session.ensureSessionId();
  try {
    const data = await getIpLocation();
    const ipInfo = data && data.data;
    const ipLocation =
      typeof ipInfo === 'string'
        ? ipInfo.trim()
        : ipInfo && (ipInfo.city || ipInfo.province);
    if (typeof ipLocation === 'string' && ipLocation.trim()) {
      await session.updateLocation(ipLocation.trim());
    }
  } catch {
    // IP 定位失败不阻断使用，用户可手动定位
  }
});
</script>
```

- [ ] **Step 4: 重写 `web/src/App.vue`**

```vue
<template>
  <router-view />
  <ToastHost />
</template>

<script setup>
import { onMounted } from 'vue';
import ToastHost from './components/ToastHost.vue';
import { useUiStore } from './stores/ui';

const ui = useUiStore();

onMounted(() => {
  ui.initTheme();
});
</script>
```

- [ ] **Step 5: 创建 `web/src/router.js` 并更新 `web/src/main.js`**

`web/src/router.js`：

```js
import { createRouter, createWebHistory } from 'vue-router';
import ChatView from './views/ChatView.vue';
import SearchView from './views/SearchView.vue';
import SearchMoreView from './views/SearchMoreView.vue';

const routes = [
  { path: '/', name: 'chat', component: ChatView },
  { path: '/search', name: 'search', component: SearchView },
  { path: '/search/more', name: 'search-more', component: SearchMoreView }
];

const router = createRouter({
  history: createWebHistory(),
  routes
});

export default router;
```

`web/src/main.js`（整体）：

```js
import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import './assets/theme.css';

createApp(App).use(createPinia()).use(router).mount('#app');
```

- [ ] **Step 6: 修改 `web/src/components/Sidebar.vue` 与 `web/src/components/ChatHeader.vue`**

`Sidebar.vue`（整体）：

```vue
<template>
  <div class="sidebar" id="sidebar" :class="{ collapsed: ui.sidebarCollapsed }">
    <div class="sidebar-header">
      <div class="sidebar-top">
        <div class="sidebar-title">TravelMate</div>
        <button class="collapse-button" @click="ui.toggleSidebar()">
          <span class="collapse-icon"></span>
        </button>
      </div>
      <button class="new-chat-button" @click="$emit('new-session')">
        <span>➕ 开启新对话</span>
      </button>
      <button class="new-chat-button nearby-search-button" @click="goSearch">
        <span>🔍 附近搜索</span>
      </button>
    </div>
    <SessionList
      @select-session="id => $emit('select-session', id)"
      @new-session="$emit('new-session')"
    />
  </div>
</template>

<script setup>
import { useRouter } from 'vue-router';
import { useUiStore } from '../stores/ui';
import SessionList from './SessionList.vue';

defineEmits(['select-session', 'new-session']);
const ui = useUiStore();
const router = useRouter();

function goSearch() {
  router.push('/search');
}
</script>
```

`ChatHeader.vue`（整体）：

```vue
<template>
  <div class="chat-header">
    <div class="header-content">
      <h1>🧳 旅行助手</h1>
      <p>智能旅行规划系统</p>
      <div class="header-search">
        <input
          v-model="keyword"
          type="search"
          class="header-search-input"
          placeholder="搜索附近美食、景点、酒店…"
          @keyup.enter="goSearch"
        />
        <button class="header-search-button" @click="goSearch">搜索</button>
      </div>
    </div>
    <button class="theme-toggle" @click="ui.toggleTheme()">
      {{ ui.theme === 'dark' ? '☀️' : '🌙' }}
    </button>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useUiStore } from '../stores/ui';

const ui = useUiStore();
const router = useRouter();
const keyword = ref('');

function goSearch() {
  const value = keyword.value.trim();
  router.push(
    value ? { path: '/search', query: { keyword: value } } : { path: '/search' }
  );
}
</script>
```

- [ ] **Step 7: 运行测试与构建验证**

Run: `cd web; npx vitest run --environment jsdom src/components/__tests__/ChatHeader.spec.js src/components/__tests__/Sidebar.spec.js`
Expected: 全部 PASS。

Run: `npm run test:web`（回到仓库根目录）
Expected: web 全部用例 PASS。

Run: `npm run build`
Expected: `vite build` 成功产出 `web/dist/index.html` 与静态资源。

- [ ] **Step 8: 手工冒烟验证**

启动后端（`node src/server/server.js`，已构建 `web/dist`），浏览器访问 `http://localhost:3001/`：
- 聊天页正常渲染，顶部有搜索框，侧边栏有「附近搜索」。
- 在顶部搜索框输入「美食」回车 → 跳到 `/search?keyword=美食`，分类标签位于「全部」，结果最多 10 条，底部（如有更多）显示「查看更多（共 N 条）」。
- 点「查看更多」→ `/search/more?...`，列表从第 1 条开始，滚动到底自动追加下一页，到末尾显示「没有更多了」。
- 聊天里搜索「杭州西湖附近有什么美食」→ POI 卡片最多 10 条 + 「查看更多」按钮，点击进入 `/search/more?...`。
- 浏览器后退可返回上一页；在 `/search`、`/search/more` 刷新页面不 404。

- [ ] **Step 9: 提交**

```powershell
git add web/src/router.js web/src/main.js web/src/App.vue web/src/views/ChatView.vue web/src/components/Sidebar.vue web/src/components/ChatHeader.vue web/src/components/__tests__/ChatHeader.spec.js web/src/components/__tests__/Sidebar.spec.js; git commit -m "feat(web): 接入 vue-router，新增搜索页入口与聊天页迁移"
```

---

### Task 9: README 更新与全量校验

**Files:**
- Modify: `README.md`（API 表格新增 `POST /api/poi/search` 行及请求示例）

**Interfaces:**
- Consumes: 前序任务完成的接口与前端功能。
- Produces: 文档与代码一致，全量测试 / lint / 构建通过。

- [ ] **Step 1: 更新 README API 表格**

在 `README.md` 的 API 表格中（`| \`POST\` | \`/api/chat\` | 多轮对话主入口 |` 行之后）新增一行：

````markdown
| `POST` | `/api/poi/search` | 周边 POI 分页搜索（分类 / 关键词 / 翻页） |
````

并在 `### \`POST /api/plan-route\`` 段之后、`### \`POST /api/chat\`` 段之前插入示例：

````markdown
### `POST /api/poi/search`

```jsonc
// Request
{
  "center": "杭州西湖",      // 可选，与 lat/lng 二选一，lat/lng 优先
  "lat": 30.246,
  "lng": 120.150,
  "keyword": "火锅",         // 可选
  "category": "food",        // 可选：all / food / sight / hotel / shopping，默认 all
  "page": 1,                 // 可选，默认 1，最大 100
  "pageSize": 25             // 可选，默认 25，最大 25
}

// Response
{
  "success": true,
  "data": {
    "center": "杭州西湖",
    "lat": 30.246,
    "lng": 120.15,
    "category": "food",
    "keyword": "火锅",
    "page": 1,
    "pageSize": 25,
    "total": 47,
    "hasMore": true,
    "items": []
  }
}
```
````

- [ ] **Step 2: 全量校验**

Run: `npm test`
Expected: 后端 Jest 全部 PASS。

Run: `npm run lint`
Expected: 无 error（若报格式问题执行 `npm run lint:fix` 后重跑）。

Run: `npm run test:web`
Expected: 前端 Vitest 全部 PASS。

Run: `npm run build`
Expected: 构建成功。

- [ ] **Step 3: 提交**

```powershell
git add README.md; git commit -m "docs(readme): 补充 POI 分页搜索接口说明"
```
