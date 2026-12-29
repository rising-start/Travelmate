import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

const mocks = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }));

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push, back: mocks.back })
}));

import FavoritesView from '../FavoritesView.vue';
import { useFavoritesStore } from '../../stores/favorites';

describe('FavoritesView', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    mocks.push.mockReset();
    mocks.back.mockReset();
  });

  it('无收藏时显示空态', () => {
    const wrapper = mount(FavoritesView);
    expect(wrapper.find('.search-empty').text()).toContain('还没有收藏');
    expect(wrapper.findAll('.poi-card')).toHaveLength(0);
  });

  it('展示已收藏地点并支持返回', async () => {
    const favorites = useFavoritesStore();
    favorites.addFavorite({ name: '店铺A', tel: '13800138000' });
    favorites.addFavorite({ name: '店铺B', tel: '' });

    const wrapper = mount(FavoritesView);
    expect(wrapper.findAll('.poi-card')).toHaveLength(2);
    expect(wrapper.text()).toContain('共收藏 2 个地点');
    expect(wrapper.text()).toContain('店铺A');

    Object.defineProperty(window.history, 'length', {
      value: 2,
      configurable: true
    });
    await wrapper.find('.search-back-button').trigger('click');
    expect(mocks.back).toHaveBeenCalled();
  });
});
