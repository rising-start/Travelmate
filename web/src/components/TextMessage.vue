<template>
  <div class="assistant-message">
    <div class="message-content">
      <template v-for="(block, index) in blocks" :key="index">
        <ul v-if="block.type === 'list'">
          <li v-for="(item, i) in block.items" :key="i">{{ item }}</li>
        </ul>
        <div v-else>{{ block.text }}</div>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  content: { type: String, default: '' }
});

const blocks = computed(() => {
  const lines = String(props.content || '').split('\n');
  const result = [];
  let list = [];
  const flush = () => {
    if (list.length) {
      result.push({ type: 'list', items: list });
      list = [];
    }
  };
  for (const line of lines) {
    const m = line.match(/^- (.*)$/);
    if (m) {
      list.push(m[1]);
    } else {
      flush();
      result.push({ type: 'text', text: line });
    }
  }
  flush();
  return result;
});
</script>
