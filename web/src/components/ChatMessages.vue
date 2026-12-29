<template>
  <div class="chat-messages" id="chat-messages" ref="container">
    <div class="assistant-message">
      <div class="message-content">
        你好！我是你的旅行助手，有什么可以帮你的吗？
      </div>
    </div>

    <template v-for="msg in chat.messages" :key="msg.id">
      <div v-if="msg.type === 'user'" class="user-message">
        <div class="message-content">{{ msg.content }}</div>
      </div>
      <div v-else-if="msg.type === 'error'" class="error-message">{{ msg.content }}</div>
      <TextMessage v-else-if="msg.type === 'text'" :content="msg.content" />
      <RouteCard v-else-if="msg.type === 'route'" :data="msg.data" />
      <PoiCard v-else-if="msg.type === 'poi'" :data="msg.data" />
    </template>

    <div v-if="chat.isTyping" class="typing-indicator">
      <span></span><span></span><span></span>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, nextTick } from 'vue';
import { useChatStore } from '../stores/chat';
import TextMessage from './TextMessage.vue';
import RouteCard from './RouteCard.vue';
import PoiCard from './PoiCard.vue';

const chat = useChatStore();
const container = ref(null);

function scrollToBottom() {
  nextTick(() => {
    if (container.value) {
      container.value.scrollTop = container.value.scrollHeight;
    }
  });
}

watch(() => chat.messages.length, scrollToBottom);
watch(() => chat.isTyping, scrollToBottom);
</script>
