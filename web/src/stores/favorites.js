import { defineStore } from 'pinia';
import { ref } from 'vue';
import { readStorage, writeStorage } from '../utils/storage';

const FAVORITES_KEY = 'poiFavorites';

export function favoriteKey(poi) {
  return `${poi?.name || ''}|${poi?.lng ?? ''}|${poi?.lat ?? ''}`;
}

function loadFavorites() {
  try {
    const raw = readStorage('local', FAVORITES_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(item => item && typeof item === 'object' && item.name)
      : [];
  } catch {
    return [];
  }
}

export const useFavoritesStore = defineStore('favorites', () => {
  const items = ref(loadFavorites());

  function persist() {
    writeStorage('local', FAVORITES_KEY, JSON.stringify(items.value));
  }

  function isFavorite(poi) {
    const key = favoriteKey(poi);
    return items.value.some(item => favoriteKey(item) === key);
  }

  function addFavorite(poi) {
    if (!poi || !poi.name || isFavorite(poi)) {
      return false;
    }
    items.value.push({
      name: poi.name,
      distance: poi.distance ?? '',
      address: poi.address ?? '',
      tel: poi.tel ?? '',
      type: poi.type ?? '',
      lng: poi.lng ?? null,
      lat: poi.lat ?? null,
      savedAt: Date.now()
    });
    persist();
    return true;
  }

  function removeFavorite(poi) {
    const key = favoriteKey(poi);
    const before = items.value.length;
    items.value = items.value.filter(item => favoriteKey(item) !== key);
    if (items.value.length !== before) {
      persist();
      return true;
    }
    return false;
  }

  function toggleFavorite(poi) {
    return removeFavorite(poi) ? false : addFavorite(poi);
  }

  return {
    items,
    isFavorite,
    addFavorite,
    removeFavorite,
    toggleFavorite
  };
});
