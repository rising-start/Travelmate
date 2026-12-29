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
      <div
        v-else-if="search.loading && search.items.length === 0"
        class="search-empty"
      >
        搜索中…
      </div>
      <div
        v-else-if="search.error && search.items.length === 0"
        class="search-empty"
      >
        <span>{{ search.error }}</span>
        <button class="search-link-button" @click="runSearch">重试</button>
      </div>
      <div v-else-if="visibleItems.length === 0" class="search-empty">
        未找到相关地点，试试其他关键词或分类。
      </div>
      <template v-else>
        <div class="search-result-summary">
          共找到 {{ search.total }} 个地点
        </div>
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
import { computed, onMounted, watch } from 'vue';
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

function querySignature(query) {
  return QUERY_KEYS.map(key => String((query || {})[key] ?? '')).join('|');
}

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

watch(
  () => route.query,
  query => {
    if (querySignature(query) === querySignature(search.buildQuery())) {
      return;
    }
    if (search.initFromQuery(query)) {
      runSearch();
    }
  }
);
</script>
