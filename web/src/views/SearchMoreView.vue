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
        <button class="search-link-button" @click="search.search()">
          重试
        </button>
      </div>
      <div v-else-if="search.items.length === 0" class="search-empty">
        未找到相关地点，试试其他关键词或分类。
      </div>
      <template v-else>
        <div class="search-result-summary">
          共找到 {{ search.total }} 个地点
        </div>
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
            <button class="search-link-button" @click="search.loadMore()">
              重试
            </button>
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
import { useUiStore } from '../stores/ui';

const route = useRoute();
const router = useRouter();
const search = useSearchStore();
const ui = useUiStore();
const sentinel = ref(null);
const supportsObserver = typeof IntersectionObserver !== 'undefined';
const QUERY_KEYS = ['keyword', 'category', 'center', 'lat', 'lng'];
let observer = null;

function querySignature(query) {
  return QUERY_KEYS.map(key => String((query || {})[key] ?? '')).join('|');
}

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
      if (
        entry &&
        entry.isIntersecting &&
        search.hasMore &&
        !search.loading &&
        !search.error
      ) {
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

watch(
  () => search.loading,
  isLoading => {
    if (
      !isLoading &&
      search.hasMore &&
      !search.error &&
      sentinel.value &&
      supportsObserver
    ) {
      observeSentinel(sentinel.value);
    }
  }
);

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
  } else {
    ui.showToast('暂无可用的当前定位，请手动输入地点', 'warning');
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

watch(
  () => route.query,
  async query => {
    if (querySignature(query) === querySignature(search.buildQuery())) {
      return;
    }
    if (search.initFromQuery(query)) {
      await search.search();
    }
  }
);

onBeforeUnmount(() => {
  if (observer) {
    observer.disconnect();
    observer = null;
  }
});
</script>
