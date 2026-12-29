<template>
  <router-view />
  <ToastHost />
  <PhoneDialog />
</template>

<script setup>
import { onMounted } from 'vue';
import ToastHost from './components/ToastHost.vue';
import PhoneDialog from './components/PhoneDialog.vue';
import { useUiStore } from './stores/ui';

const ui = useUiStore();

onMounted(() => {
  ui.initTheme();
});
</script>
