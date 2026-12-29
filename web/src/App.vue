<template>
  <router-view />
  <ToastHost />
</template>

<script setup>
import { onMounted } from 'vue';
import ToastHost from './components/ToastHost.vue';
import { useUiStore } from './stores/ui';

const ui = useUiStore();

onMounted(() => {
  ui.initTheme();
});
</script>
