<template>
  <Sidebar @select-session="onSelectSession" @new-session="onNewSession" />
  <div class="main-content">
    <div class="chat-container">
      <ChatHeader />
      <ChatMessages />
      <ChatInput @reset="onNewSession" />
    </div>
  </div>
  <ToastHost />
</template>

<script setup>
import { onMounted } from 'vue';
import Sidebar from './components/Sidebar.vue';
import ChatHeader from './components/ChatHeader.vue';
import ChatMessages from './components/ChatMessages.vue';
import ChatInput from './components/ChatInput.vue';
import ToastHost from './components/ToastHost.vue';
import { useSessionStore } from './stores/session';
import { useChatStore } from './stores/chat';
import { useUiStore } from './stores/ui';
import { getIpLocation } from './api/client';

const session = useSessionStore();
const chat = useChatStore();
const ui = useUiStore();

const PLACEHOLDERS = ['点击定位', '正在定位...', '浏览器不支持定位', '定位失败，请手动输入'];

function syncLoadedLocation() {
  if (PLACEHOLDERS.includes(session.currentLocation)) {
    return Promise.resolve();
  }
  return session.updateLocation(
    session.currentLocation,
    session.currentLat,
    session.currentLng
  );
}

async function onSelectSession(id) {
  const found = session.loadSession(id);
  if (found) {
    chat.loadMessages(found.messages);
    ui.showToast('会话已加载', 'success');
    await syncLoadedLocation();
  }
}

async function onNewSession() {
  chat.clearChat();
  await session.ensureSessionId(true);
  session.clearLocation();
  session.saveCurrentSession(chat.messages);
  ui.showToast('新会话已创建', 'success');
}

onMounted(async () => {
  ui.initTheme();
  const recent = session.loadMostRecentSession();
  if (recent) {
    chat.loadMessages(recent.messages);
    await syncLoadedLocation();
    return;
  }
  await session.ensureSessionId();
  try {
    const data = await getIpLocation();
    const ipInfo = data && data.data;
    const ipLocation =
      typeof ipInfo === 'string'
        ? ipInfo.trim()
        : ipInfo && (ipInfo.city || ipInfo.province);
    if (typeof ipLocation === 'string' && ipLocation.trim()) {
      await session.updateLocation(ipLocation.trim());
    }
  } catch {
    // IP 定位失败不阻断使用，用户可手动定位
  }
});
</script>
