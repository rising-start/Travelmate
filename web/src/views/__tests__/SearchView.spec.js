import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  back: vi.fn(),
  query: {}
}));

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: mocks.query }),
  useRouter: () => ({
    replace: mocks.replace,
    push: mocks.push,
    back: mocks.back
  })
}));

vi.mock('../../api/client', () => ({
  fetchSession: vi.fn(),
  postChat: vi.fn(),
  postUpdateLocation: vi.fn(),
  postReverseGeocode: vi.fn(),
  getIpLocation: vi.fn(),
  searchPoi: vi.fn()
}));

import SearchView from '../SearchView.vue';
import * as api from '../../api/client';

function makeItems(count) {
  return Array.from({ length: count }, (_, i) => ({
    name: `P${i + 1}`,
    distance: (i + 1) * 10,
    address: '',
    tel: '',
    type: '',
    lng: 120,
    lat: 30
  }));
}

describe('SearchView', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    sessionStorage.clear();
    vi.clearAllMocks();
    mocks.query = { center: '西湖', category: 'all' };
  });

  it('只渲染前 10 条并显示查看更多按钮，点击跳转 /search/more', async () => {
    api.searchPoi.mockResolvedValue({
      success: true,
      data: {
        center: '西湖',
        lat: 30,
        lng: 120,
        category: 'all',
        keyword: '',
        page: 1,
        pageSize: 25,
        total: 60,
        hasMore: true,
        items: makeItems(25)
      }
    });

    const wrapper = mount(SearchView);
    await flushPromises();

    expect(wrapper.findAll('.poi-card')).toHaveLength(10);
    const more = wrapper.find('.poi-more-button');
    expect(more.exists()).toBe(true);
    await more.trigger('click');
    expect(mocks.push).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/search/more' })
    );
  });

  it('总数不超过 10 时不显示查看更多', async () => {
    api.searchPoi.mockResolvedValue({
      success: true,
      data: {
        center: '西湖',
        lat: 30,
        lng: 120,
        category: 'all',
        keyword: '',
        page: 1,
        pageSize: 25,
        total: 6,
        hasMore: false,
        items: makeItems(6)
      }
    });

    const wrapper = mount(SearchView);
    await flushPromises();

    expect(wrapper.findAll('.poi-card')).toHaveLength(6);
    expect(wrapper.find('.poi-more-button').exists()).toBe(false);
  });
});
