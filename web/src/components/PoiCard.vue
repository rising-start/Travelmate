<template>
  <div class="assistant-message">
    <div class="message-content">
      <h4>在 {{ data.center }} 附近找到以下 {{ data.keywords }}：</h4>

      <PoiListItem v-for="(poi, index) in results" :key="index" :poi="poi" />

      <button v-if="hasMoreEntry" class="poi-more-button" @click="goMore">
        查看更多 →
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import PoiListItem from './PoiListItem.vue';

const props = defineProps({
  data: { type: Object, default: () => ({}) }
});

const router = useRouter();

const results = computed(() => (props.data.results || []).slice(0, 10));
const hasMoreEntry = computed(
  () => results.value.length > 0 && props.data.hasMore !== false
);

function goMore() {
  router.push({
    path: '/search/more',
    query: {
      center: props.data.center || '',
      keyword: props.data.keywords || '',
      category: props.data.category || 'all'
    }
  });
}
</script>
