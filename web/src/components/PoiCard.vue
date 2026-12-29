<template>
  <div class="assistant-message">
    <div class="message-content">
      <h4>在 {{ data.center }} 附近找到以下 {{ data.keywords }}：</h4>

      <div v-for="(poi, index) in data.results || []" :key="index" class="poi-card">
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
    </div>
  </div>
</template>

<script setup>
import { navigateTo, callPhone } from '../utils/actions';
import { useUiStore } from '../stores/ui';

defineProps({
  data: { type: Object, default: () => ({}) }
});

const ui = useUiStore();

const ICONS = {
  '餐厅': '🍔',
  '酒店': '🏨',
  '景点': '⛰️',
  '咖啡馆': '☕',
  '商场': '🛍️',
  '医院': '🏥',
  '银行': '🏦',
  '学校': '🏫'
};

function poiIcon(type) {
  return ICONS[type] || '📍';
}

function favorite(name) {
  ui.showToast('已收藏 ' + name, 'success');
}
</script>
