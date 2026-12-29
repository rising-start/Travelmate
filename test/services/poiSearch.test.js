const {
  resolveSearchFilter,
  resolveCenter,
  searchPoi
} = require('../../src/services/poiSearch');

describe('resolveSearchFilter', () => {
  it('全部 + 空关键词不限定类型', () => {
    expect(resolveSearchFilter('', 'all')).toEqual({
      category: 'all',
      keywords: '',
      types: ''
    });
  });

  it('全部 + 普通关键词只传关键词', () => {
    expect(resolveSearchFilter('火锅', 'all')).toEqual({
      category: 'all',
      keywords: '火锅',
      types: ''
    });
  });

  it('分类 + 关键词同时生效', () => {
    expect(resolveSearchFilter('火锅', 'food')).toEqual({
      category: 'food',
      keywords: '火锅',
      types: '050000'
    });
  });

  it('全部 + 分类别名关键词转为分类并丢弃关键词', () => {
    expect(resolveSearchFilter('美食', 'all')).toEqual({
      category: 'food',
      keywords: '',
      types: '050000'
    });
    expect(resolveSearchFilter('好玩的', 'all')).toEqual({
      category: 'sight',
      keywords: '',
      types: '110000'
    });
  });

  it('分类与关键词别名一致时丢弃关键词', () => {
    expect(resolveSearchFilter('美食', 'food')).toEqual({
      category: 'food',
      keywords: '',
      types: '050000'
    });
  });

  it('非法分类回退为 all', () => {
    expect(resolveSearchFilter('', 'unknown')).toEqual({
      category: 'all',
      keywords: '',
      types: ''
    });
  });
});

describe('resolveCenter', () => {
  it('坐标优先且不调用 geocode', async () => {
    const mcp = { geocode: jest.fn() };
    const center = await resolveCenter(
      { center: '杭州西湖', lat: 30.2, lng: 120.1 },
      mcp
    );
    expect(center).toEqual({
      name: '杭州西湖',
      latitude: 30.2,
      longitude: 120.1
    });
    expect(mcp.geocode).not.toHaveBeenCalled();
  });

  it('仅有地名时调用 geocode 解析坐标', async () => {
    const mcp = {
      geocode: jest.fn().mockResolvedValue({ longitude: 120.1, latitude: 30.2 })
    };
    const center = await resolveCenter({ center: '杭州西湖' }, mcp);
    expect(center).toEqual({
      name: '杭州西湖',
      latitude: 30.2,
      longitude: 120.1
    });
  });

  it('geocode 失败或缺少中心返回 null', async () => {
    const mcp = { geocode: jest.fn().mockResolvedValue(null) };
    expect(await resolveCenter({ center: '不存在' }, mcp)).toBeNull();
    expect(await resolveCenter({}, mcp)).toBeNull();
  });

  it('空白字符串坐标不视为有效中心', async () => {
    const mcp = { geocode: jest.fn() };
    expect(await resolveCenter({ lat: ' ', lng: ' ' }, mcp)).toBeNull();
    expect(mcp.geocode).not.toHaveBeenCalled();
  });
});

describe('searchPoi', () => {
  it('缺少中心返回 400 且不调用高德', async () => {
    const mcp = {
      geocode: jest.fn().mockResolvedValue(null),
      searchNearbyPage: jest.fn()
    };
    const res = await searchPoi({ center: '未知' }, { mcp });
    expect(res.ok).toBe(false);
    expect(res.status).toBe(400);
    expect(mcp.searchNearbyPage).not.toHaveBeenCalled();
  });

  it('映射分页结果并计算 hasMore', async () => {
    const mcp = {
      searchNearbyPage: jest.fn().mockResolvedValue({
        pois: [
          {
            name: 'A',
            address: 'addr',
            distance: 100,
            location: { longitude: 120.1, latitude: 30.2 },
            tel: '123',
            type: 't'
          }
        ],
        total: 60
      })
    };
    const res = await searchPoi(
      { lat: 30.2, lng: 120.1, category: 'food', page: 1, pageSize: 25 },
      { mcp }
    );
    expect(res.ok).toBe(true);
    expect(mcp.searchNearbyPage).toHaveBeenCalledWith(
      { longitude: 120.1, latitude: 30.2 },
      { keywords: '', types: '050000', radius: 3000, page: 1, pageSize: 25 }
    );
    expect(res.data.center).toBe('30.2000, 120.1000');
    expect(res.data.lat).toBe(30.2);
    expect(res.data.lng).toBe(120.1);
    expect(res.data.category).toBe('food');
    expect(res.data.keyword).toBe('');
    expect(res.data.page).toBe(1);
    expect(res.data.pageSize).toBe(25);
    expect(res.data.total).toBe(60);
    expect(res.data.hasMore).toBe(true);
    expect(res.data.items[0]).toEqual({
      name: 'A',
      distance: 100,
      address: 'addr',
      tel: '123',
      type: 't',
      lng: 120.1,
      lat: 30.2
    });
  });

  it('到达最大页数时 hasMore 为 false', async () => {
    const mcp = {
      searchNearbyPage: jest.fn().mockResolvedValue({ pois: [], total: 99999 })
    };
    const res = await searchPoi({ lat: 1, lng: 2, page: 100 }, { mcp });
    expect(res.data.page).toBe(100);
    expect(res.data.hasMore).toBe(false);
  });

  it('非法 page/pageSize 夹紧到合法范围', async () => {
    const mcp = {
      searchNearbyPage: jest.fn().mockResolvedValue({ pois: [], total: 0 })
    };
    const res = await searchPoi(
      { lat: 1, lng: 2, page: -5, pageSize: 100 },
      { mcp }
    );
    expect(mcp.searchNearbyPage).toHaveBeenCalledWith(
      { longitude: 2, latitude: 1 },
      { keywords: '', types: '', radius: 3000, page: 1, pageSize: 25 }
    );
    expect(res.data.page).toBe(1);
    expect(res.data.pageSize).toBe(25);
  });
});
