const MCP = require('../../src/services/mcp');

describe('MCP.searchNearbyPage', () => {
  let mcp;

  beforeEach(() => {
    mcp = new MCP('test-key');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('拼装分页、类型与关键词参数并返回总数', async () => {
    const spy = jest.spyOn(mcp, 'httpGet').mockResolvedValue(
      JSON.stringify({
        status: '1',
        count: '47',
        pois: [
          {
            name: 'A',
            address: 'addr',
            distance: '120',
            location: '120.1,30.2',
            tel: '',
            type: '餐饮服务'
          }
        ]
      })
    );

    const res = await mcp.searchNearbyPage(
      { longitude: 120, latitude: 30 },
      { keywords: '火锅', types: '050000', radius: 3000, page: 2, pageSize: 25 }
    );

    expect(spy).toHaveBeenCalledTimes(1);
    const url = spy.mock.calls[0][0];
    expect(url).toContain('page_num=2');
    expect(url).toContain('offset=25');
    expect(url).toContain('types=050000');
    expect(url).toContain(`keywords=${encodeURIComponent('火锅')}`);
    expect(url).toContain('radius=3000');
    expect(res.total).toBe(47);
    expect(res.pois).toEqual([
      {
        name: 'A',
        address: 'addr',
        distance: 120,
        location: { longitude: 120.1, latitude: 30.2 },
        tel: '',
        type: '餐饮服务'
      }
    ]);
  });

  it('夹紧分页参数且不传空 keywords/types', async () => {
    const spy = jest
      .spyOn(mcp, 'httpGet')
      .mockResolvedValue(JSON.stringify({ status: '1', count: '0', pois: [] }));

    await mcp.searchNearbyPage(
      { longitude: 120, latitude: 30 },
      { keywords: '', types: '', page: 999, pageSize: 100 }
    );

    const url = spy.mock.calls[0][0];
    expect(url).toContain('page_num=100');
    expect(url).toContain('offset=25');
    expect(url).not.toContain('keywords=');
    expect(url).not.toContain('types=');
  });

  it('count 缺失时回退为结果条数', async () => {
    jest.spyOn(mcp, 'httpGet').mockResolvedValue(
      JSON.stringify({
        status: '1',
        pois: [
          {
            name: 'B',
            address: '',
            distance: '10',
            location: '120,30',
            tel: '',
            type: ''
          }
        ]
      })
    );

    const res = await mcp.searchNearbyPage(
      { longitude: 120, latitude: 30 },
      {}
    );
    expect(res.total).toBe(1);
  });

  it('高德失败或请求异常时返回空结果', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(mcp, 'httpGet').mockRejectedValue(new Error('network'));

    const res = await mcp.searchNearbyPage(
      { longitude: 120, latitude: 30 },
      {}
    );
    expect(res).toEqual({ pois: [], total: 0 });
  });

  it('高德返回空数组等非字符串字段时归一化为空串', async () => {
    jest.spyOn(mcp, 'httpGet').mockResolvedValue(
      JSON.stringify({
        status: '1',
        count: '1',
        pois: [
          {
            name: 'C',
            address: [],
            distance: '5',
            location: '120,30',
            tel: [],
            type: '餐饮服务'
          }
        ]
      })
    );

    const res = await mcp.searchNearbyPage(
      { longitude: 120, latitude: 30 },
      {}
    );
    expect(res.pois[0].name).toBe('C');
    expect(res.pois[0].address).toBe('');
    expect(res.pois[0].tel).toBe('');
    expect(res.pois[0].type).toBe('餐饮服务');
  });

  it('缺少坐标时返回空结果且不发请求', async () => {
    const spy = jest.spyOn(mcp, 'httpGet');

    const res = await mcp.searchNearbyPage(null, {});
    expect(res).toEqual({ pois: [], total: 0 });
    expect(spy).not.toHaveBeenCalled();
  });
});
