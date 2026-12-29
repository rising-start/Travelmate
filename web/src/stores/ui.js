import { defineStore } from 'pinia';
import { ref } from 'vue';
import { readStorage, writeStorage } from '../utils/storage';

const THEME_KEY = 'theme';
const SIDEBAR_KEY = 'sidebarCollapsed';

export const useUiStore = defineStore('ui', () => {
  const theme = ref(
    readStorage('local', THEME_KEY) === 'dark' ? 'dark' : 'light'
  );
  const sidebarCollapsed = ref(readStorage('local', SIDEBAR_KEY) === 'true');
  const toasts = ref([]);
  const phoneDialog = ref(null);

  function applyTheme() {
    document.body.classList.toggle('dark-mode', theme.value === 'dark');
  }

  function initTheme() {
    applyTheme();
  }

  function toggleTheme() {
    theme.value = theme.value === 'dark' ? 'light' : 'dark';
    writeStorage('local', THEME_KEY, theme.value);
    applyTheme();
  }

  function toggleSidebar() {
    sidebarCollapsed.value = !sidebarCollapsed.value;
    writeStorage('local', SIDEBAR_KEY, String(sidebarCollapsed.value));
  }

  function showToast(message, type = 'info') {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    toasts.value.push({ id, message, type });
    setTimeout(() => {
      toasts.value = toasts.value.filter(t => t.id !== id);
    }, 3000);
  }

  function showPhoneDialog(tel, name = '') {
    phoneDialog.value = { tel: String(tel || '').trim(), name };
  }

  function closePhoneDialog() {
    phoneDialog.value = null;
  }

  return {
    theme,
    sidebarCollapsed,
    toasts,
    phoneDialog,
    initTheme,
    toggleTheme,
    toggleSidebar,
    showToast,
    showPhoneDialog,
    closePhoneDialog
  };
});
