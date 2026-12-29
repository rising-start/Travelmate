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
    if (
      partial.center !== undefined ||
      partial.lat !== undefined ||
      partial.lng !== undefined
    ) {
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
    items.value = [];
    page.value = 0;
    total.value = 0;
    hasMore.value = false;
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
      hasMore.value = Boolean(data.hasMore);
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
