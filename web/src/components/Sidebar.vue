<template>
  <div class="sidebar" id="sidebar" :class="{ collapsed: ui.sidebarCollapsed }">
    <div class="sidebar-header">
      <div class="sidebar-top">
        <div class="sidebar-title">TravelMate</div>
        <button class="collapse-button" @click="ui.toggleSidebar()">
          <span class="collapse-icon"></span>
        </button>
      </div>
      <button class="new-chat-button" @click="$emit('new-session')">
        <span>➕ 开启新对话</span>
      </button>
    </div>
    <SessionList
      @select-session="id => $emit('select-session', id)"
      @new-session="$emit('new-session')"
    />
  </div>
</template>

<script setup>
import { useUiStore } from '../stores/ui';
import SessionList from './SessionList.vue';

defineEmits(['select-session', 'new-session']);
const ui = useUiStore();
</script>
