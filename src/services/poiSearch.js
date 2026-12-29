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
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string' && value.trim() === '') {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

async function resolveCenter(params = {}, mcp) {
  const lat = toFiniteNumber(params.lat);
  const lng = toFiniteNumber(params.lng);
  const rawName = typeof params.center === 'string' ? params.center.trim() : '';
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
