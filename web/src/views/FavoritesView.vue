<template>
  <div class="main-content">
    <div class="search-container">
      <div class="search-topbar">
        <button class="search-back-button" @click="goBack">← 返回</button>
        <h2 class="favorites-title">我的收藏</h2>
      </div>

      <div v-if="favorites.items.length === 0" class="search-empty">
        还没有收藏的地点，点击卡片上的「收藏」即可保存。
      </div>
      <template v-else>
        <div class="search-result-summary">
          共收藏 {{ favorites.items.length }} 个地点
        </div>
        <div class="search-result-list">
          <PoiListItem
            v-for="item in favorites.items"
            :key="favoriteKey(item)"
            :poi="item"
          />
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { useRouter } from 'vue-router';
import PoiListItem from '../components/PoiListItem.vue';
import { favoriteKey, useFavoritesStore } from '../stores/favorites';

const router = useRouter();
const favorites = useFavoritesStore();

function goBack() {
  if (window.history.length > 1) {
    router.back();
  } else {
    router.push('/');
  }
}
</script>
