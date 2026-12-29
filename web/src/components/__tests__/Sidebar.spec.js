import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

const mocks = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push })
}));

import Sidebar from '../Sidebar.vue';

describe('Sidebar 附近搜索入口', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    sessionStorage.clear();
    localStorage.clear();
    mocks.push.mockReset();
  });

  it('点击附近搜索跳转 /search', async () => {
    const wrapper = mount(Sidebar);
    const btn = wrapper.find('.nearby-search-button');
    expect(btn.exists()).toBe(true);
    await btn.trigger('click');
    expect(mocks.push).toHaveBeenCalledWith('/search');
  });

  it('点击我的收藏跳转 /favorites', async () => {
    const wrapper = mount(Sidebar);
    const btn = wrapper.find('.favorites-button');
    expect(btn.exists()).toBe(true);
    expect(btn.text()).toContain('我的收藏');
    await btn.trigger('click');
    expect(mocks.push).toHaveBeenCalledWith('/favorites');
  });
});
