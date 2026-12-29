<template>
  <div class="session-list" id="session-list">
    <div v-for="group in groups" :key="group.key" class="session-group">
      <div class="session-group-title">{{ group.title }}</div>
      <div
        v-for="item in group.items"
        :key="item.id"
        class="session-item"
        :class="{ active: item.id === session.sessionId }"
        @click="$emit('select-session', item.id)"
      >
        <div class="session-info">
          <div class="session-name">{{ item.name }}</div>
          <div class="session-preview">{{ previewOf(item) }}</div>
        </div>
        <div style="display: flex; align-items: flex-start; gap: 10px;">
          <div class="session-time">{{ timeOf(item) }}</div>
          <div class="session-actions">
            <button
              class="session-action-button"
              title="重命名"
              @click.stop="onRename(item)"
            >✏️</button>
            <button
              class="session-action-button"
              title="删除"
              @click.stop="onDelete(item)"
            >🗑️</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useSessionStore } from '../stores/session';
import { useUiStore } from '../stores/ui';

const emit = defineEmits(['select-session', 'new-session']);
const session = useSessionStore();
const ui = useUiStore();

const groups = computed(() => [
  { key: 'today', title: '今天', items: session.groupedSessions.today },
  { key: 'yesterday', title: '昨天', items: session.groupedSessions.yesterday },
  { key: 'sevenDays', title: '7天内', items: session.groupedSessions.sevenDays }
]);

function previewOf(item) {
  const last = item.messages && item.messages[item.messages.length - 1];
  const text = last ? stripTags(last.content || '新会话') : '新会话';
  return text.length > 30 ? `${text.substring(0, 30)}...` : text;
}

function stripTags(text) {
  return String(text).replace(/<[^>]*>/g, '');
}

function timeOf(item) {
  return new Date(item.lastActive).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit'
  });
}

function onRename(item) {
  const name = window.prompt('请输入新的会话名称:', item.name);
  if (name && name.trim()) {
    session.renameSession(item.id, name);
    ui.showToast('会话已重命名', 'success');
  }
}

function onDelete(item) {
  session.deleteSession(item.id);
  ui.showToast('会话已删除', 'success');
  if (item.id === session.sessionId) {
    emit('new-session');
  }
}
</script>
