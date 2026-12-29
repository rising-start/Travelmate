<template>
  <div class="location-bar">
    <div class="location-button">
      <span class="location-icon" @click="onLocate">📍</span>
      <span
        v-if="!editing"
        class="location-text"
        id="current-location-text"
        @click="startEdit"
      >{{ locating ? '正在定位...' : session.currentLocation }}</span>
      <input
        v-else
        ref="inputEl"
        v-model="draft"
        type="text"
        class="location-edit-input"
        @blur="commitEdit"
        @keypress.enter="$event.target.blur()"
      >
    </div>
  </div>
</template>

<script setup>
import { ref, nextTick } from 'vue';
import { useSessionStore } from '../stores/session';
import { useUiStore } from '../stores/ui';
import { postReverseGeocode } from '../api/client';

const session = useSessionStore();
const ui = useUiStore();

const editing = ref(false);
const locating = ref(false);
const draft = ref('');
const inputEl = ref(null);

function startEdit() {
  if (locating.value) {
    return;
  }
  draft.value = session.currentLocation === '点击定位' ? '' : session.currentLocation;
  editing.value = true;
  nextTick(() => {
    inputEl.value?.focus();
    inputEl.value?.select();
  });
}

async function commitEdit() {
  editing.value = false;
  const value = draft.value.trim();
  if (value && value !== session.currentLocation) {
    await session.updateLocation(value);
    ui.showToast('位置已更新：' + value, 'success');
  }
}

async function reverseGeocode(latitude, longitude) {
  const data = await postReverseGeocode(latitude, longitude);
  if (data.success && data.location) {
    return data.location;
  }
  throw new Error('逆地理编码无结果');
}

function onLocate() {
  const current = session.currentLocation;
  if (current && current !== '点击定位') {
    if (!window.confirm(`当前位置是：${current}，是否重新定位？`)) {
      return;
    }
  }
  if (!navigator.geolocation) {
    ui.showToast('浏览器不支持定位', 'warning');
    session.setLocation('浏览器不支持定位');
    return;
  }
  locating.value = true;
  navigator.geolocation.getCurrentPosition(
    async position => {
      const { latitude, longitude } = position.coords;
      const fallback = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
      try {
        const name = await reverseGeocode(latitude, longitude);
        locating.value = false;
        await session.updateLocation(name, latitude, longitude);
        ui.showToast('定位成功', 'success');
      } catch {
        locating.value = false;
        session.setLocation(fallback, latitude, longitude);
        await session.updateLocation(fallback, latitude, longitude);
        ui.showToast('获取位置名称失败，已使用坐标', 'warning');
      }
    },
    () => {
      locating.value = false;
      session.setLocation('定位失败，请手动输入');
      ui.showToast('定位失败，请检查权限或手动输入', 'error');
    },
    { timeout: 10000, maximumAge: 0 }
  );
}
</script>
