<template>
  <div class="poi-card">
    <div class="poi-header">
      <span class="poi-name">{{ poi.name }}</span>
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
      <button
        class="action-button"
        @click="navigateTo(poi.lng, poi.lat, poi.name)"
      >
        <span>🗺️</span> 导航
      </button>
      <button class="action-button" @click="call">📞 呼叫</button>
      <button
        class="action-button favorite-button"
        :class="{ favorited: favorited }"
        @click="toggleFavorite"
      >
        {{ favorited ? '💖 已收藏' : '❤️ 收藏' }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { navigateTo } from '../utils/actions';
import { useFavoritesStore } from '../stores/favorites';
import { useUiStore } from '../stores/ui';

const props = defineProps({
  poi: { type: Object, required: true }
});

const favorites = useFavoritesStore();
const ui = useUiStore();

const favorited = computed(() => favorites.isFavorite(props.poi));

function call() {
  const tel = String(props.poi.tel || '').trim();
  if (!tel) {
    ui.showToast('暂无联系电话', 'warning');
    return;
  }
  ui.showPhoneDialog(tel, props.poi.name);
}

function toggleFavorite() {
  const added = favorites.toggleFavorite(props.poi);
  ui.showToast(
    added ? `已收藏 ${props.poi.name}` : `已取消收藏 ${props.poi.name}`,
    'success'
  );
}
</script>
