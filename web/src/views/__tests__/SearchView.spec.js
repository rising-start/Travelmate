import { describe, it, expect, vi, beforeEach } from 'vitest';
import { reactive } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  back: vi.fn(),
  route: null
}));

vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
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

function makeData(overrides = {}) {
  return {
    center: '西湖',
    lat: 30,
    lng: 120,
    category: 'all',
    keyword: '',
    page: 1,
    pageSize: 25,
    total: 6,
    hasMore: false,
    items: makeItems(6),
    ...overrides
  };
}

describe('SearchView', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    sessionStorage.clear();
    vi.clearAllMocks();
    mocks.route = reactive({ query: { center: '西湖', category: 'all' } });
  });

  it('只渲染前 10 条并显示查看更多按钮，点击跳转 /search/more', async () => {
    api.searchPoi.mockResolvedValue({
      success: true,
      data: makeData({ total: 60, hasMore: true, items: makeItems(25) })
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
      data: makeData({ total: 6, hasMore: false, items: makeItems(6) })
    });

    const wrapper = mount(SearchView);
    await flushPromises();

    expect(wrapper.findAll('.poi-card')).toHaveLength(6);
    expect(wrapper.find('.poi-more-button').exists()).toBe(false);
  });

  it('同路由 query 变化（如从聊天再次搜索或浏览器后退）重新加载结果', async () => {
    api.searchPoi
      .mockResolvedValueOnce({
        success: true,
        data: makeData({ total: 6, hasMore: false, items: makeItems(6) })
      })
      .mockResolvedValueOnce({
        success: true,
        data: makeData({
          category: 'food',
          keyword: '火锅',
          total: 2,
          hasMore: false,
          items: makeItems(2)
        })
      });

    const wrapper = mount(SearchView);
    await flushPromises();
    expect(api.searchPoi).toHaveBeenCalledTimes(1);

    mocks.route.query = { center: '西湖', category: 'food', keyword: '火锅' };
    await flushPromises();

    expect(api.searchPoi).toHaveBeenCalledTimes(2);
    expect(api.searchPoi).toHaveBeenLastCalledWith(
      expect.objectContaining({
        center: '西湖',
        category: 'food',
        keyword: '火锅'
      })
    );
    expect(wrapper.findAll('.poi-card')).toHaveLength(2);
  });
});
