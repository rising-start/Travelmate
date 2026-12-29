<template>
  <div class="chat-input-area">
    <div class="input-container">
      <LocationBar />
      <textarea
        ref="inputEl"
        v-model="text"
        class="message-input"
        id="message-input"
        :placeholder="placeholder"
        rows="1"
        @input="autoResize"
        @keydown.enter.exact.prevent="send"
      ></textarea>
      <button
        class="send-button"
        id="send-button"
        :disabled="chat.isTyping"
        @click="send"
      >
        📤
      </button>
    </div>

    <div class="quick-actions">
      <button
        class="quick-button"
        :disabled="chat.isTyping"
        @click="onRoute"
      >🚗 <span>路线规划</span></button>
      <button
        v-for="item in templates"
        :key="item.label"
        class="quick-button"
        :disabled="chat.isTyping"
        @click="fillTemplate(item.text)"
      >{{ item.icon }} <span>{{ item.label }}</span></button>
      <button class="quick-button" @click="$emit('reset')">🔄 <span>重置对话</span></button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, nextTick } from 'vue';
import { useChatStore, ROUTE_PLANNING_CMD } from '../stores/chat';
import { useSessionStore } from '../stores/session';
import LocationBar from './LocationBar.vue';

defineEmits(['reset']);

const chat = useChatStore();
const session = useSessionStore();
const text = ref('');
const inputEl = ref(null);

const placeholder = computed(() => {
  if (chat.waitingFor === 'origin') {
    return '请输入出发地...';
  }
  if (chat.waitingFor === 'destination') {
    return '请输入目的地...';
  }
  return '输入消息...';
});

const templates = computed(() => [
  { text: '附近有什么好吃的？', label: '美食推荐', icon: '🍔' },
  { text: '附近有什么酒店？', label: '酒店推荐', icon: '🏨' },
  { text: '附近有什么好玩的？', label: '景点推荐', icon: '⛰️' },
  { text: '天气怎么样？', label: '天气查询', icon: '☀️' },
  {
    text:
      session.currentLocation && session.currentLocation !== '点击定位'
        ? `去${session.currentLocation}有什么建议？`
        : '请先定位，再查询出行建议',
    label: '出行建议',
    icon: '💡'
  }
]);

function autoResize(event) {
  const el = event.target;
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
}

function resetInput() {
  text.value = '';
  nextTick(() => {
    if (inputEl.value) {
      inputEl.value.style.height = 'auto';
    }
  });
}

async function send() {
  if (chat.isTyping) {
    return;
  }
  const value = text.value.trim();
  if (!value) {
    return;
  }
  resetInput();
  await chat.sendMessage(value);
}

async function onRoute() {
  if (chat.isTyping) {
    return;
  }
  await chat.sendSpecialMessage(ROUTE_PLANNING_CMD, '🚗 我想规划路线');
}

function fillTemplate(value) {
  text.value = value;
  nextTick(() => {
    if (inputEl.value) {
      inputEl.value.style.height = 'auto';
      inputEl.value.style.height =
        Math.min(inputEl.value.scrollHeight, 120) + 'px';
      inputEl.value.focus();
    }
  });
}
</script>
