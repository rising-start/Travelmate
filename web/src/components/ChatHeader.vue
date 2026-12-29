<template>
  <div class="chat-header">
    <div class="header-content">
      <h1>🧳 旅行助手</h1>
      <p>智能旅行规划系统</p>
    </div>
    <button class="theme-toggle" @click="ui.toggleTheme()">
      {{ ui.theme === 'dark' ? '☀️' : '🌙' }}
    </button>
  </div>
</template>

<script setup>
import { useUiStore } from '../stores/ui';

const ui = useUiStore();
</script>
