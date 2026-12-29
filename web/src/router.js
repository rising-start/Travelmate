import { createRouter, createWebHistory } from 'vue-router';
import ChatView from './views/ChatView.vue';
import SearchView from './views/SearchView.vue';
import SearchMoreView from './views/SearchMoreView.vue';
import FavoritesView from './views/FavoritesView.vue';

const routes = [
  { path: '/', name: 'chat', component: ChatView },
  { path: '/search', name: 'search', component: SearchView },
  { path: '/search/more', name: 'search-more', component: SearchMoreView },
  { path: '/favorites', name: 'favorites', component: FavoritesView }
];

const router = createRouter({
  history: createWebHistory(),
  routes
});

export default router;
