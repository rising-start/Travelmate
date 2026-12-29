import { createRouter, createWebHistory } from 'vue-router';
import ChatView from './views/ChatView.vue';
import SearchView from './views/SearchView.vue';
import SearchMoreView from './views/SearchMoreView.vue';

const routes = [
  { path: '/', name: 'chat', component: ChatView },
  { path: '/search', name: 'search', component: SearchView },
  { path: '/search/more', name: 'search-more', component: SearchMoreView }
];

const router = createRouter({
  history: createWebHistory(),
  routes
});

export default router;
