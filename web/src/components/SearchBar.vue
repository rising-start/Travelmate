<template>
  <div class="search-bar">
    <div class="search-input-row">
      <input
        v-model="draftKeyword"
        class="search-input"
        type="search"
        placeholder="搜索美食、景点、酒店…"
        @keyup.enter="emitSearch"
      />
      <button class="search-submit" @click="emitSearch">搜索</button>
    </div>

    <div class="search-category-tabs">
      <button
        v-for="item in categories"
        :key="item.key"
        class="search-category-tab"
        :class="{ active: item.key === category }"
        @click="$emit('select-category', item.key)"
      >
        {{ item.label }}
      </button>
    </div>

    <div class="search-center-row">
      <template v-if="!editing">
        <span>当前范围：{{ center || '未定位' }}</span>
        <button class="search-link-button" @click="startEdit">修改</button>
        <button class="search-link-button" @click="$emit('use-location')">
          使用当前定位
        </button>
      </template>
      <template v-else>
        <input
          v-model="draftCenter"
          class="search-center-input"
          type="text"
          placeholder="输入地点名称"
          @keyup.enter="commitCenter"
        />
        <button class="search-link-button" @click="commitCenter">确定</button>
        <button class="search-link-button" @click="editing = false">取消</button>
      </template>
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import { CATEGORY_OPTIONS } from '../stores/search';

const props = defineProps({
  keyword: { type: String, default: '' },
  category: { type: String, default: 'all' },
  center: { type: String, default: '' }
});

const emit = defineEmits([
  'search',
  'select-category',
  'change-center',
  'use-location'
]);

const categories = CATEGORY_OPTIONS;
const draftKeyword = ref(props.keyword);
const draftCenter = ref('');
const editing = ref(false);

watch(
  () => props.keyword,
  value => {
    draftKeyword.value = value;
  }
);

function emitSearch() {
  emit('search', draftKeyword.value.trim());
}

function startEdit() {
  draftCenter.value = props.center || '';
  editing.value = true;
}

function commitCenter() {
  const value = draftCenter.value.trim();
  editing.value = false;
  if (value) {
    emit('change-center', { name: value });
  }
}
</script>
