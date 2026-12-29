# POI 搜索分页与「查看更多」页面设计文档

> 日期：2026-12-29
> 状态：设计已批准，待进入实施计划

## 1. 背景与目标

当前 POI 搜索完全嵌在聊天流里：

1. `src/skills/POISkill.js:132-137` 只展示前 5 条（`displayResults = pois.slice(0, 5)`，`session.setLastPoiIndex(5)`），高德请求 `limit=20` 且不分页。
2. 「查看更多」是聊天指令：`src/skills/ShowMoreSkill.js:21-29` 每次从 `session.lastPoiResults` 再切 5 条，以纯文本回复，没有独立页面。
3. `src/services/mcp.js:1230-1259` 的 `searchNearby()` 只传 `keywords`，没有 `types`（分类检索）与 `page_num`（翻页）参数。
4. 前端是 Vue 3 + Pinia 单页聊天界面，**未引入 vue-router**（`web/package.json`），`PoiCard.vue` 只是平铺渲染后端返回的结果，没有跳转入口。

**目标**：参照高德地图，实现「搜索全部 POI → 结果页只显示前 10 条 → 点击『查看更多』跳转完整结果页 → 滚动到底自动加载下一页」的完整体验，并同时提供独立搜索入口（搜索框 + 分类标签）与聊天内「查看更多」跳转。聊天与搜索共用同一套后端搜索能力与 POI 卡片展示。

## 2. 已确认决策

| 维度 | 选择 |
| :--- | :--- |
| 搜索入口 | 两者都要：侧边栏「附近搜索」+ 聊天页顶栏搜索框 + 聊天 POI 卡片「查看更多」按钮 |
| 分页方式 | 滚动自动加载（`IntersectionObserver` 触底拉下一页，防重复触发） |
| 分类标签 | 全部 / 美食 / 景点 / 酒店 / 购物（5 个），映射高德 POI `types` 编码 |
| 页面跳转 | 引入 `vue-router`（`/`、`/search`、`/search/more`），URL 可刷新/分享/前进后退 |
| 搜索中心 | 默认用会话共享的当前定位；页面顶部显示「当前范围：XX」，可点击手动输入地点修改 |
| 聊天「查看更多」行为 | 跳到 `/search/more`，从第 1 条完整展示该次搜索的全部结果（含卡片已看过的前 10 条） |
| 结果条目操作 | 复用现有「导航 / 呼叫 / 收藏」操作 |
| 明确不做 | 地图底图/标记渲染、结果筛选排序、关键词联想补全、多城市分页去重 |

## 3. 总体架构与工程结构

前端新增 3 个路由页面与搜索 store；后端新增一个无状态分页搜索接口，并给 `mcp.js` 增加分页查询方法。现有 `/api/chat`、`POISkill` 会话缓存逻辑、`ShowMoreSkill` 全部保留，避免回归。

```text
travel-assistant/
├── src/
│   ├── services/
│   │   ├── mcp.js                    # 新增 searchNearbyPage()，不改 searchNearby()
│   │   └── poiSearch.js              # 新增：分类映射、中心点解析、分页搜索服务
│   ├── server/server.js              # 新增 POST /api/poi/search 与 SPA 回退
│   └── skills/POISkill.js            # 展示 5 → 10 条，data 增加 category
├── test/
│   └── services/poiSearch.test.js    # 新增
└── web/
    ├── package.json                  # 新增 vue-router 依赖
    └── src/
        ├── main.js                   # 挂载 router
        ├── router.js                 # 新增：/ → ChatView，/search → SearchView，/search/more → SearchMoreView
        ├── App.vue                   # 改为 <router-view> + <ToastHost>
        ├── views/
        │   ├── ChatView.vue          # 由现 App.vue 的聊天内容迁移而来
        │   ├── SearchView.vue        # 搜索结果页（前 10 + 查看更多）
        │   └── SearchMoreView.vue    # 完整结果页（无限滚动）
        ├── components/
        │   ├── SearchBar.vue         # 搜索框 + 分类标签 + 当前范围栏
        │   ├── PoiListItem.vue       # 单条 POI（从 PoiCard 抽取，三处复用）
        │   └── PoiCard.vue           # 改为渲染前 10 条 + 「查看更多」按钮
        ├── stores/
        │   └── search.js             # 新增：搜索条件、结果、分页状态
        └── api/client.js             # 新增 searchPoi()
```

## 4. 后端设计

### 4.1 高德分页查询

`mcp.js` 新增 `searchNearbyPage(location, { keywords, types, radius, page, pageSize })`：

- 调用 `https://restapi.amap.com/v3/place/around`，参数：`location=${lng},${lat}`、`radius`（默认 3000，米）、`sortrule=distance`、`page_num=${page}`、`offset=${pageSize}`；仅当 `keywords` / `types` 非空时分别传 `keywords` / `types`。
- 返回 `{ pois: Poi[], total: number }`：`pois` 字段归一化与现有 `searchNearby()` 完全一致（`name / address / distance / location{longitude,latitude} / tel / type`）；`total` 取高德响应体的 `count`（缺失时回退为 `pois.length`）。
- 参数约束：`page` 取 `1..100`、`pageSize` 取 `1..25`（高德硬限制，越界夹紧）。
- 错误与空结果统一返回 `{ pois: [], total: 0 }`，不抛异常。
- 现有 `searchNearby()` 保持不变，聊天侧旧调用路径不受影响。

### 4.2 分类与关键词映射（`src/services/poiSearch.js`）

| 分类键 | 标签 | 高德 `types` |
| :--- | :--- | :--- |
| `all` | 全部 | 不传 |
| `food` | 美食 | `050000` |
| `sight` | 景点 | `110000` |
| `hotel` | 酒店 | `100000` |
| `shopping` | 购物 | `060000` |

- `keyword` 命中分类别名时直接视为对应分类，不重复作为 `keywords` 传给高德：`美食 / 餐厅 / 好吃的 / 吃饭 → food`、`景点 / 好玩的 / 逛逛 → sight`、`酒店 / 住宿 / 住 → hotel`、`购物 / 商场 → shopping`。
- 组合规则：
  - 选分类 + 有关键词（非别名）→ `types=分类码` 且 `keywords=关键词`（高德按交集检索）。
  - 选「全部」+ 有关键词 → 只传 `keywords`。
  - 选分类 + 无关键词 → 只传 `types`。
  - 选「全部」+ 无关键词 → `keywords`、`types` 均不传（高德周边搜索默认返回周边全部 POI）。若实测接口要求至少一个条件，回退为常见大类 `types` 合集（`050000|060000|100000|110000|120000|090000`），实施时用真实 Key 验证。
- 中心点解析：请求给了 `lat` + `lng` 直接用坐标；否则对 `center` 调 `mcp.geocode(center)` 取坐标；都没有或地理编码失败则返回 400 / 错误。
- 响应同时回传解析后的 `center`（名称）与 `lat`、`lng`，供前端范围栏展示与写回 URL。

### 4.3 新增接口 `POST /api/poi/search`

```jsonc
// Request
{
  "center": "杭州西湖",   // 可选，与 lat/lng 二选一
  "lat": 30.246, "lng": 120.150, // 可选，优先级高于 center
  "keyword": "火锅",      // 可选
  "category": "food",     // 可选，缺省 "all"；非法值按 "all" 处理
  "page": 1,              // 可选，默认 1
  "pageSize": 25          // 可选，默认 25，最大 25
}

// Response 200
{
  "success": true,
  "data": {
    "center": "杭州西湖风景名胜区",
    "lat": 30.246,
    "lng": 120.150,
    "category": "food",
    "keyword": "火锅",
    "page": 1,
    "pageSize": 25,
    "total": 47,
    "hasMore": true,
    "items": [
      {
        "name": "XX火锅",
        "distance": 320,
        "address": "……",
        "tel": "……",
        "type": "餐饮服务;中餐厅;火锅店",
        "lng": 120.151,
        "lat": 30.248
      }
    ]
  }
}
```

- 校验与错误：请求体非法 JSON 或缺少中心点返回 400 `{ success:false, error }`；高德调用失败返回 200 + 空 `items`、`total: 0`（前端按空结果展示）。
- `hasMore = page * pageSize < total && page < 100`。
- 实现放在 `server/server.js` 的现有路由分发中，沿用 `readJsonBody`、`/api/*` 限流（60 次/分钟/IP）；不读写会话（无状态），不做会话缓存写入。

## 5. 前端设计

### 5.1 路由（`web/src/router.js`）

使用 `createWebHistory`：

| 路径 | 组件 | 用途 |
| :--- | :--- | :--- |
| `/` | `ChatView` | 现有聊天页 |
| `/search` | `SearchView` | 搜索结果页：前 10 条 + 「查看更多」 |
| `/search/more` | `SearchMoreView` | 完整结果页：滚动自动加载 |

- 两个搜索页共用 query 参数：`keyword`、`category`（缺省 `all`）、`center`、`lat`、`lng`。query 缺省值由页面自行补全，写回 URL 用 `router.replace` 避免污染历史记录。
- 服务端静态托管目前没有 SPA 回退（`server.js:373-388` 读不到文件即 404），直接刷新 `/search` 会 404：需在静态文件处理中，当 GET 请求路径无扩展名且对应文件不存在时回退返回 `web/dist/index.html`；保留现有 `blockedDirs`、隐藏文件与路径穿越防护不变。

### 5.2 `search` store（`web/src/stores/search.js`）

- 状态：`center`（名称）、`centerLat`、`centerLng`、`keyword`、`category`、`items[]`、`page`、`pageSize`（25）、`total`、`hasMore`、`loading`、`error`、`needCenter`。
- 动作：
  - `initFromQuery(query)`：从路由 query + 会话 store 当前定位 (`session.currentLocation / currentLat / currentLng`) 初始化条件；若既无 `center` 也无 `lat/lng`，置 `needCenter = true` 且不发请求，由页面提示「请先输入搜索地点或点击定位」。
  - `search()`：重置 `items/page` 后请求第 1 页；成功写入结果、`total`、`hasMore`，并把解析后的 `center/lat/lng` 写回 URL。
  - `loadMore()`：`loading || !hasMore` 时直接返回；请求 `page + 1` 页追加到 `items`，按 `name + lng + lat` 去重，更新 `page/hasMore`。
  - `setCategory(category)` / `setKeyword(keyword)` / `setCenter(name, lat, lng)`：更新条件并 `router.replace` 同步 URL、调用 `search()`。
- 竞态：每次 `search()` 递增请求序号，响应回来序号不一致则丢弃；`loadMore()` 期间 `loading=true` 拒绝并发。

### 5.3 搜索结果页 `SearchView.vue`

- 顶部 `SearchBar`：
  - 输入框（关键词，可空）+ 搜索按钮；回车/点击触发 `setKeyword`。
  - 分类标签栏：全部 / 美食 / 景点 / 酒店 / 购物，点击即 `setCategory` 重新搜索。
  - 范围栏：`当前范围：{center}`，点击展开一个输入框（确认后 `setCenter(name)`，由后端 geocode），或点「使用当前定位」按钮（取会话 store 的定位坐标 `setCenter(location, lat, lng)`）；无定位时该按钮置灰并提示。
- 结果区：`items.slice(0, 10)` 渲染 `PoiListItem`；底部操作区：
  - `total > 10 || hasMore` 时显示按钮「查看更多（共 {{ total }} 条）」→ `router.push({ path: '/search/more', query })`。
  - 加载中骨架/「搜索中…」；无结果显示「未找到相关地点，试试其他关键词或分类」；请求失败显示错误信息 + 「重试」按钮。
- 页面挂载与 `route.query` 变化时调用 `initFromQuery` + `search()`（同一条件不重复请求）。

### 5.4 完整结果页 `SearchMoreView.vue`

- 复用 `SearchBar`（条件变更时用 `router.replace('/search', query)` 回到搜索结果页重新开始，避免两页状态歧义）与同一 `search` store。
- 进入页面时总是调用 `initFromQuery` + `search()` 重新拉取第 1 页，再按滚动加载后续页。
- 列表渲染全部已加载 `items`（从第 1 条开始，含前 10 条），每条为 `PoiListItem`。
- 无限滚动：列表底部放 1 个哨兵元素，`IntersectionObserver`（`rootMargin: '200px'`）进入视口且 `hasMore && !loading` 时调 `loadMore()`；组件卸载时 `disconnect()`。不支持 `IntersectionObserver` 的环境回退为底部「加载更多」按钮。
- 状态：加载下一页时底部显示「加载中…」；`hasMore=false` 时显示「没有更多了」；结果为空/失败同上。

### 5.5 `PoiListItem.vue` 与 `PoiCard.vue`

- 新增 `PoiListItem.vue`：展示单条 POI（图标/名称/距离/地址/电话/类型）与「导航 / 呼叫 / 收藏」操作，样式从现有 `PoiCard.vue:6-32` 抽取，`ICONS` 映射与 `utils/actions` 的 `navigateTo`、`callPhone` 原样复用。
- `PoiCard.vue` 改为遍历 `data.results.slice(0, 10)` 渲染 `PoiListItem`，卡片底部增加「查看更多」按钮：`router.push({ path: '/search/more', query: { center: data.center, keyword: data.keywords, category: data.category || 'all' } })`。

### 5.6 聊天页改动（`ChatView.vue` / `Sidebar.vue` / `POISkill.js`）

- `App.vue` 的聊天内容整体迁入 `ChatView.vue`（现有 `onMounted` 初始化、会话选择/新建逻辑不变）；`App.vue` 只保留 `<router-view />` + `<ToastHost />`。
- `Sidebar.vue` 在「开启新对话」下方增加「附近搜索」按钮，点击 `router.push('/search')`。
- `ChatHeader.vue` 增加轻量搜索框：输入关键词回车 → `router.push({ path: '/search', query: { keyword } })`（中心取会话当前定位，由 `SearchView` 初始化时附带）。
- `POISkill.js`：`displayResults` 由 `pois.slice(0, 5)` 改为 `pois.slice(0, 10)`，`session.setLastPoiIndex(10)`；返回的 `data` 增加 `category` 字段（关键词命中别名时映射为 `food/sight/hotel/shopping`，否则 `all`），保留原 `center/keywords/results` 字段不变。
- `ShowMoreSkill` 保持原样不改动（聊天里说“查看更多”仍可追加下一批文本结果，不影响新按钮跳转）。
- `chat.js` store 的 `dispatchResult` 无需改动，`data.type === 'poi'` 的渲染仍交给 `PoiCard`。

## 6. 边界与错误处理

- 中心缺失：搜索页不自动发请求，范围栏高亮并提示先输入地点或定位。
- 无结果：非错误提示「未找到相关地点」+ 建议换关键词/分类。
- 高德报错/超时：接口落空结果；前端展示「加载失败，请重试」，`loadMore` 失败不递增 `page`，可再次触底重试。
- 滚动重复触发：`loading` 标志 + 请求序号双重保护；`hasMore=false` 后不再请求。
- 上限：单页 25 条，最多 100 页（2500 条），到达后 `hasMore=false`。
- 刷新 `/search`、`/search/more`：由后端 SPA 回退返回 `index.html`，前端按 URL query 重建条件并重新搜索。
- 浏览器前进/后退：条件变化用 `router.replace` 还是 `push` 的约定——同页内切换关键词/分类/范围用 `replace`，跨页跳转（聊天→搜索、搜索→查看更多）用 `push`，保证返回键回到上一页。
- 进度与已有能力：不改现有会话 Token 机制、`/api/chat` 契约与聊天消息持久化。

## 7. 测试

- 后端（Jest，新增 `test/services/poiSearch.test.js`）：
  - 分类别名映射与 `types` 参数生成；分类+关键词、「全部」+关键词、「全部」+空关键词三种组合的请求参数。
  - 中心点解析：坐标优先、`geocode` 成功/失败、两者皆缺返回错误。
  - `hasMore` 计算：`page * pageSize < total`、第 100 页封顶、`total` 缺失回退。
  - `mcp.searchNearbyPage`：mock `httpGet`，校验 `page_num/offset/types` 拼装与返回 `{ pois, total }`。
- 前端（Vitest）：
  - `stores/search.spec.js`：`initFromQuery` 缺失中心不发请求；`search()` 重置分页；`loadMore()` 去重、`loading` 并发保护、失败不递增 `page`、请求序号丢弃过期响应。
  - `components/PoiCard.spec.js`：只渲染 10 条；点击「查看更多」触发带正确 query 的路由跳转（mock router）。
  - `views/SearchView.spec.js`：搜索页只显示前 10 条并出现「查看更多」按钮；`total <= 10` 不显示按钮。
  - `views/SearchMoreView.spec.js`：mock `IntersectionObserver` 触发 `loadMore()`；`hasMore=false` 显示「没有更多了」。
- 手工验证：真实高德 Key 下核查「全部」无关键词请求的返回；`/search`、`/search/more` 直接刷新不 404。
