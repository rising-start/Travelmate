import { describe, it, expect, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { favoriteKey, useFavoritesStore } from '../favorites';
import { readStorage } from '../../utils/storage';

const poi = {
  name: '测试餐厅',
  distance: 99,
  address: '测试地址',
  tel: '13800138000',
  type: '餐饮服务',
  lng: 120.1,
  lat: 30.2
};

describe('favorites store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
  });

  it('收藏与取消收藏会持久化到 localStorage', () => {
    const store = useFavoritesStore();
    expect(store.items).toHaveLength(0);
    expect(store.isFavorite(poi)).toBe(false);

    expect(store.toggleFavorite(poi)).toBe(true);
    expect(store.items).toHaveLength(1);
    expect(store.isFavorite(poi)).toBe(true);
    expect(favoriteKey(store.items[0])).toBe(favoriteKey(poi));
    expect(JSON.parse(readStorage('local', 'poiFavorites'))).toHaveLength(1);

    expect(store.toggleFavorite(poi)).toBe(false);
    expect(store.items).toHaveLength(0);
    expect(store.isFavorite(poi)).toBe(false);
    expect(JSON.parse(readStorage('local', 'poiFavorites'))).toHaveLength(0);
  });

  it('从 localStorage 恢复收藏且不会重复添加', () => {
    localStorage.setItem('poiFavorites', JSON.stringify([poi]));
    setActivePinia(createPinia());
    const store = useFavoritesStore();

    expect(store.items).toHaveLength(1);
    expect(store.isFavorite(poi)).toBe(true);
    expect(store.addFavorite(poi)).toBe(false);
    expect(store.items).toHaveLength(1);
  });

  it('损坏的本地数据被安全忽略', () => {
    localStorage.setItem('poiFavorites', '{broken');
    setActivePinia(createPinia());
    const store = useFavoritesStore();
    expect(store.items).toEqual([]);
  });
});
