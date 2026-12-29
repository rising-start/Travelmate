import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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

import SearchMoreView from '../SearchMoreView.vue';
import * as api from '../../api/client';

const observers = [];

class MockIntersectionObserver {
  constructor(callback) {
    this.callback = callback;
    this.disconnected = false;
    this.observed = null;
    observers.push(this);
  }
  observe(element) {
    this.observed = element;
  }
  disconnect() {
    this.disconnected = true;
  }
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

function makePage(page, total, hasMore, items) {
  return {
    success: true,
    data: {
      center: '西湖',
      lat: 30,
      lng: 120,
      category: 'all',
      keyword: '',
      page,
      pageSize: 25,
      total,
      hasMore,
      items
    }
  };
}

describe('SearchMoreView', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    sessionStorage.clear();
    vi.clearAllMocks();
    observers.length = 0;
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    mocks.route = reactive({ query: { center: '西湖', category: 'all' } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('触底时自动加载下一页、加载期间不重复触发，并在没有更多时提示', async () => {
    api.searchPoi
      .mockResolvedValueOnce(makePage(1, 30, true, makeItems(1, 25)))
      .mockResolvedValueOnce(makePage(2, 30, false, makeItems(26, 5)));

    const wrapper = mount(SearchMoreView);
    await flushPromises();

    expect(wrapper.findAll('.poi-card')).toHaveLength(25);
    expect(observers).toHaveLength(1);
    expect(observers[0].observed).toBe(
      wrapper.find('.search-sentinel').element
    );

    observers[0].callback([{ isIntersecting: true }]);
    observers[0].callback([{ isIntersecting: true }]);
    await flushPromises();

    expect(api.searchPoi).toHaveBeenCalledTimes(2);
    expect(wrapper.findAll('.poi-card')).toHaveLength(30);
    expect(wrapper.text()).toContain('没有更多了');
  });

  it('追加页条目全部重复时重建观察者继续加载', async () => {
    api.searchPoi
      .mockResolvedValueOnce(makePage(1, 60, true, makeItems(1, 25)))
      .mockResolvedValueOnce(makePage(2, 50, true, makeItems(1, 25)))
      .mockResolvedValueOnce(makePage(3, 30, false, makeItems(26, 5)));

    const wrapper = mount(SearchMoreView);
    await flushPromises();
    expect(wrapper.findAll('.poi-card')).toHaveLength(25);
    expect(observers).toHaveLength(1);

    observers[0].callback([{ isIntersecting: true }]);
    await flushPromises();

    expect(wrapper.findAll('.poi-card')).toHaveLength(25);
    expect(observers).toHaveLength(2);
    expect(observers[0].disconnected).toBe(true);

    observers[1].callback([{ isIntersecting: true }]);
    await flushPromises();

    expect(api.searchPoi).toHaveBeenCalledTimes(3);
    expect(wrapper.findAll('.poi-card')).toHaveLength(30);
    expect(wrapper.text()).toContain('没有更多了');
  });
});
