<template>
  <div class="steps-content">
    <div v-for="(step, index) in steps" :key="index">
      <div v-if="step.type === 'metro'" class="metro-step-card">
        <div class="step-header">
          <div class="line-indicator" :style="{ backgroundColor: lineColor(step.line) }">
            {{ step.line }}
          </div>
          <div class="step-info">
            <div class="station-info">{{ step.start }} → {{ step.end }}</div>
            <div class="step-details">经过{{ step.stops }}站</div>
          </div>
        </div>
      </div>

      <div v-else-if="step.type === 'walk'" class="walk-step-card">
        <div class="step-header">
          <div class="line-indicator" style="background-color: #999999">🚶</div>
          <div class="step-info">
            <div class="station-info">步行至目的地</div>
            <div class="step-details">
              {{ formatDistance(step.distance_meters) }} · 约{{ step.duration_minutes }}分钟
            </div>
          </div>
        </div>
      </div>

      <div v-else-if="step.type === 'bus'" class="bus-step-card">
        <div class="step-header">
          <div class="line-indicator" style="background-color: #4CAF50">🚌</div>
          <div class="step-info">
            <div class="station-info">{{ step.start }} → {{ step.end }}</div>
            <div class="step-details">{{ step.line }} · 经过{{ step.stops }}站</div>
          </div>
        </div>
      </div>

      <div
        v-else-if="step.type === 'railway' || step.type === 'train'"
        class="railway-step-card"
      >
        <div class="step-header">
          <div class="line-indicator" style="background-color: #FF9800">🚄</div>
          <div class="step-info">
            <div class="station-info">{{ step.start }} → {{ step.end }}</div>
            <div class="step-details">
              {{ step.line }} ·
              <template v-if="step.stops !== undefined">经过{{ step.stops }}站</template>
              <template v-else>约{{ step.duration_minutes }}分钟</template>
            </div>
          </div>
        </div>
      </div>

      <div v-else-if="step.type === 'plane'" class="plane-step-card">
        <div class="step-header">
          <div class="line-indicator" style="background-color: #2196F3">✈️</div>
          <div class="step-info">
            <div class="station-info">{{ step.start }} → {{ step.end }}</div>
            <div class="step-details">{{ step.line }} · 约{{ step.duration_minutes }}分钟</div>
          </div>
        </div>
      </div>

      <div v-else-if="step.type === 'drive'" class="drive-step-card">
        <div class="step-header">
          <div class="line-indicator" style="background-color: #4CAF50">🚗</div>
          <div class="step-info">
            <div class="station-info">{{ step.start }} → {{ step.end }}</div>
            <div class="step-details">
              约{{ step.duration_minutes }}分钟 · {{ formatDistance(step.distance_meters) }}
            </div>
          </div>
        </div>
      </div>

      <div v-if="index < steps.length - 1" class="transfer-indicator">
        <div class="transfer-line"></div>
        <div class="transfer-text">换乘</div>
      </div>
    </div>
  </div>
</template>

<script setup>
defineProps({
  steps: { type: Array, default: () => [] }
});

const METRO_COLORS = {
  '1号线': '#F3D03E',
  '2号线': '#0060A9',
  '3号线': '#F47920',
  '4号线': '#008C45',
  '5号线': '#C23B22',
  '6号线': '#8A3F8F',
  '8号线': '#0099B0',
  '11号线': '#8B5A2B',
  '18号线': '#1E3A8A',
  '广佛线': '#00B5AD'
};

function lineColor(line) {
  return METRO_COLORS[line] || '#999999';
}

function formatDistance(meters) {
  if (meters === undefined || meters === null) return '';
  return meters < 1000 ? `${meters}米` : `${(meters / 1000).toFixed(1)}公里`;
}
</script>
