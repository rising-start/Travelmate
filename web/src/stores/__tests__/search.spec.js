import { describe, it, expect, beforeEach, vi } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useSearchStore } from '../search';
import { useSessionStore } from '../session';
import * as api from '../../api/client';

vi.mock('../../api/client', () => ({
  fetchSession: vi.fn(),
  postChat: vi.fn(),
  postUpdateLocation: vi.fn(),
  postReverseGeocode: vi.fn(),
  getIpLocation: vi.fn(),
  searchPoi: vi.fn()
}));

function makeData(overrides = {}) {
  return {
    center: '杭州西湖',
    lat: 30.2,
    lng: 120.1,
    category: 'all',
    keyword: '',
    page: 1,
    pageSize: 25,
    total: 60,
    hasMore: true,
    items: [
      {
        name: 'A',
        distance: 10,
        address: '',
        tel: '',
        type: '',
        lng: 120,
        lat: 30
      }
    ],
    ...overrides
  };
}

describe('search store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it('query 无中心且会话无定位时标记 needCenter 且不发请求', () => {
    const search = useSearchStore();
    const session = useSessionStore();
    session.clearLocation();

    expect(search.initFromQuery({})).toBe(false);
    expect(search.needCenter).toBe(true);
    expect(api.searchPoi).not.toHaveBeenCalled();
  });

  it('无 query 中心时回退到会话定位', () => {
    const search = useSearchStore();
    const session = useSessionStore();
    session.setLocation('广州塔', 23.1, 113.3);

    expect(search.initFromQuery({ category: 'food', keyword: '火锅' })).toBe(
      true
    );
    expect(search.center).toBe('广州塔');
    expect(search.centerLat).toBe(23.1);
    expect(search.centerLng).toBe(113.3);
    expect(search.buildQuery()).toEqual({
      category: 'food',
      keyword: '火锅',
      center: '广州塔',
      lat: '23.1',
      lng: '113.3'
    });
  });

  it('会话仅更新地名时清除旧坐标，不再携带过期的经纬度', async () => {
    const search = useSearchStore();
    const session = useSessionStore();
    session.setLocation('广州塔', 23.1, 113.3);
    session.setLocation('北京');
    api.searchPoi.mockResolvedValue({
      success: true,
      data: makeData({ center: '北京' })
    });

    expect(search.initFromQuery({})).toBe(true);
    expect(search.center).toBe('北京');
    expect(search.centerLat).toBeNull();
    expect(search.centerLng).toBeNull();

    await search.search();

    expect(api.searchPoi).toHaveBeenCalledWith({
      category: 'all',
      page: 1,
      pageSize: 25,
      center: '北京'
    });
  });

  it('search 成功后写入结果与分页状态', async () => {
    api.searchPoi.mockResolvedValue({ success: true, data: makeData() });
    const search = useSearchStore();
    search.setConditions({ center: '杭州西湖' });

    await search.search();

    expect(search.items).toHaveLength(1);
    expect(search.total).toBe(60);
    expect(search.hasMore).toBe(true);
    expect(search.page).toBe(1);
    expect(api.searchPoi).toHaveBeenCalledWith({
      category: 'all',
      page: 1,
      pageSize: 25,
      center: '杭州西湖'
    });
  });

  it('loadMore 追加下一页并去重', async () => {
    api.searchPoi
      .mockResolvedValueOnce({ success: true, data: makeData() })
      .mockResolvedValueOnce({
        success: true,
        data: makeData({
          page: 2,
          hasMore: false,
          items: [
            {
              name: 'A',
              distance: 10,
              address: '',
              tel: '',
              type: '',
              lng: 120,
              lat: 30
            },
            {
              name: 'B',
              distance: 20,
              address: '',
              tel: '',
              type: '',
              lng: 120,
              lat: 30
            }
          ]
        })
      });
    const search = useSearchStore();
    search.setConditions({ center: '杭州西湖' });
    await search.search();

    await search.loadMore();

    expect(search.items.map(i => i.name)).toEqual(['A', 'B']);
    expect(search.page).toBe(2);
    expect(search.hasMore).toBe(false);
  });

  it('loading 期间重复 loadMore 不重复请求', async () => {
    let resolveMore;
    api.searchPoi
      .mockResolvedValueOnce({ success: true, data: makeData() })
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            resolveMore = resolve;
          })
      );
    const search = useSearchStore();
    search.setConditions({ center: '杭州西湖' });
    await search.search();

    const first = search.loadMore();
    await search.loadMore();

    expect(api.searchPoi).toHaveBeenCalledTimes(2);
    resolveMore({
      success: true,
      data: makeData({ page: 2, hasMore: false, items: [] })
    });
    await first;
  });

  it('loadMore 失败不递增 page 且保留 hasMore 供重试', async () => {
    api.searchPoi
      .mockResolvedValueOnce({ success: true, data: makeData() })
      .mockRejectedValueOnce(new Error('网络错误'));
    const search = useSearchStore();
    search.setConditions({ center: '杭州西湖' });
    await search.search();

    await search.loadMore();

    expect(search.page).toBe(1);
    expect(search.hasMore).toBe(true);
    expect(search.error).toBe('网络错误');
  });

  it('过期响应被丢弃', async () => {
    let resolveFirst;
    api.searchPoi
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            resolveFirst = resolve;
          })
      )
      .mockResolvedValueOnce({
        success: true,
        data: makeData({
          keyword: '新',
          items: [
            {
              name: 'NEW',
              distance: 1,
              address: '',
              tel: '',
              type: '',
              lng: 1,
              lat: 1
            }
          ]
        })
      });
    const search = useSearchStore();
    search.setConditions({ center: '杭州西湖' });
    const first = search.search();
    search.setConditions({ keyword: '新' });
    await search.search();

    resolveFirst({
      success: true,
      data: makeData({
        items: [
          {
            name: 'OLD',
            distance: 2,
            address: '',
            tel: '',
            type: '',
            lng: 2,
            lat: 2
          }
        ]
      })
    });
    await first;

    expect(search.items.map(i => i.name)).toEqual(['NEW']);
  });
});
