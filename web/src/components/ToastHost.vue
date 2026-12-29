<template>
  <div
    v-for="toast in ui.toasts"
    :key="toast.id"
    class="toast"
    :class="toast.type"
  >
    {{ iconOf(toast.type) }} {{ toast.message }}
  </div>
</template>

<script setup>
import { useUiStore } from '../stores/ui';

const ui = useUiStore();

function iconOf(type) {
  if (type === 'success') return '✅';
  if (type === 'error') return '❌';
  if (type === 'warning') return '⚠️';
  return 'ℹ️';
}
</script>
