import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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

import SearchMoreView from '../SearchMoreView.vue';
import * as api from '../../api/client';

let observerCallback = null;

class MockIntersectionObserver {
  constructor(callback) {
    observerCallback = callback;
  }
  observe() {}
  disconnect() {}
}

function makeItems(start, count) {
  return Array.from({ length: count }, (_, i) => ({
    name: `P${start + i}`,
    distance: (start + i) * 10,
    address: '',
    tel: '',
    type: '',
    lng: 120,
    lat: 30
  }));
}

describe('SearchMoreView', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    sessionStorage.clear();
    vi.clearAllMocks();
    observerCallback = null;
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    mocks.query = { center: '西湖', category: 'all' };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('触底时自动加载下一页并在没有更多时提示', async () => {
    api.searchPoi
      .mockResolvedValueOnce({
        success: true,
        data: {
          center: '西湖',
          lat: 30,
          lng: 120,
          category: 'all',
          keyword: '',
          page: 1,
          pageSize: 25,
          total: 30,
          hasMore: true,
          items: makeItems(1, 25)
        }
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          center: '西湖',
          lat: 30,
          lng: 120,
          category: 'all',
          keyword: '',
          page: 2,
          pageSize: 25,
          total: 30,
          hasMore: false,
          items: makeItems(26, 5)
        }
      });

    const wrapper = mount(SearchMoreView);
    await flushPromises();

    expect(wrapper.findAll('.poi-card')).toHaveLength(25);
    expect(typeof observerCallback).toBe('function');

    observerCallback([{ isIntersecting: true }]);
    await flushPromises();

    expect(wrapper.findAll('.poi-card')).toHaveLength(30);
    expect(wrapper.text()).toContain('没有更多了');
  });
});
