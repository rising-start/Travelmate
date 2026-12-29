<template>
  <div class="chat-header">
    <div class="header-content">
      <h1>🧳 旅行助手</h1>
      <p>智能旅行规划系统</p>
      <div class="header-search">
        <input
          v-model="keyword"
          type="search"
          class="header-search-input"
          placeholder="搜索附近美食、景点、酒店…"
          @keyup.enter="goSearch"
        />
        <button class="header-search-button" @click="goSearch">搜索</button>
      </div>
    </div>
    <button class="theme-toggle" @click="ui.toggleTheme()">
      {{ ui.theme === 'dark' ? '☀️' : '🌙' }}
    </button>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useUiStore } from '../stores/ui';

const ui = useUiStore();
const router = useRouter();
const keyword = ref('');

function goSearch() {
  const value = keyword.value.trim();
  router.push(
    value ? { path: '/search', query: { keyword: value } } : { path: '/search' }
  );
}
</script>
