<template>
  <div class="assistant-message">
    <div class="message-content">
      <h4>从 {{ data.origin }} 到 {{ data.destination }} 的出行方案</h4>

      <div
        v-for="(scheme, index) in data.schemes || []"
        :key="index"
        class="route-card"
        :class="{ recommended: index === data.recommended_index }"
      >
        <div class="card-header">
          <span class="scheme-type">{{ schemeIcon(scheme.type) }} {{ scheme.type }}</span>
          <span v-if="index === data.recommended_index" class="recommended-badge">⭐ 推荐</span>
        </div>
        <div class="card-metrics">
          <span class="metric time">⏱️ {{ scheme.duration }}</span>
          <span class="metric cost">💰 {{ scheme.cost }}</span>
          <span class="metric distance">📍 {{ scheme.distance }}</span>
        </div>

        <div v-if="scheme.time_breakdown" class="card-section">
          <strong>🚶 时间构成:</strong> {{ scheme.time_breakdown }}
        </div>
        <div v-if="scheme.metro_lines && scheme.metro_lines.length" class="card-section">
          <strong>🚇 途经地铁:</strong> {{ scheme.metro_lines.join('、') }}
        </div>

        <div
          v-if="scheme.structuredSteps && scheme.structuredSteps.length || scheme.steps && scheme.steps.length"
          class="card-section"
        >
          <button class="toggle-steps" @click="toggleSteps(index)">
            {{ expanded[index] ? '👣 收起详细换乘' : '👣 查看详细换乘' }}
          </button>
          <TransferSteps
            v-if="expanded[index] && scheme.structuredSteps && scheme.structuredSteps.length"
            :steps="scheme.structuredSteps"
          />
          <div v-else-if="expanded[index]" class="step-list">
            <div v-for="(step, i) in scheme.steps" :key="i" class="step-item">
              <div class="step-number">{{ i + 1 }}</div>
              <div class="step-text">{{ step }}</div>
            </div>
          </div>
        </div>

        <div
          v-if="index === data.recommended_index && scheme.recommendation_reason"
          class="card-section recommendation"
        >
          <strong>📝 推荐理由:</strong> {{ scheme.recommendation_reason }}
        </div>

        <div
          v-if="scheme.dest_coord && scheme.dest_coord.lng && scheme.dest_coord.lat"
          class="card-section"
        >
          <button
            class="action-button"
            @click="navigateTo(scheme.dest_coord.lng, scheme.dest_coord.lat, data.destination)"
          >🗺️ 导航</button>
        </div>
      </div>

      <div v-if="data.natural_advice" class="natural-advice">
        <p>💡 {{ data.natural_advice }}</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive } from 'vue';
import TransferSteps from './TransferSteps.vue';
import { navigateTo } from '../utils/actions';

defineProps({
  data: { type: Object, default: () => ({}) }
});

const expanded = reactive({});

function toggleSteps(index) {
  expanded[index] = !expanded[index];
}

const ICONS = {
  '驾车': '🚗',
  '公共交通': '🚌',
  '公交': '🚌',
  '地铁': '🚇',
  '骑行': '🚴‍♂️',
  '步行': '🚶‍♂️'
};

function schemeIcon(type) {
  return ICONS[type] || '🚗';
}
</script>
