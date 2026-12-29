const POISkill = require('../../src/skills/POISkill');

function createSession() {
  return {
    currentLat: null,
    currentLng: null,
    getLastSearchedLocation: jest.fn().mockReturnValue(null),
    getLastDestination: jest.fn().mockReturnValue(null),
    getLastMentionedLocation: jest.fn().mockReturnValue(null),
    getLastOrigin: jest.fn().mockReturnValue(null),
    getBestLocationForContext: jest.fn().mockReturnValue('杭州西湖'),
    getCurrentLocation: jest.fn().mockReturnValue(null),
    setLastPoiResults: jest.fn(),
    setLastPoiIndex: jest.fn(),
    setLastPoiKeywords: jest.fn(),
    updateLastSearchedLocation: jest.fn()
  };
}

function makePois(count) {
  return Array.from({ length: count }, (_, i) => ({
    name: `P${i + 1}`,
    address: 'addr',
    distance: (i + 1) * 10,
    location: { longitude: 120, latitude: 30 },
    tel: '',
    type: '餐饮服务'
  }));
}

describe('POISkill 展示前 10 条', () => {
  it('搜索结果 20 条时只展示前 10 条并记录游标、分类与 hasMore', async () => {
    const mcp = {
      geocode: jest.fn().mockResolvedValue({ longitude: 120, latitude: 30 }),
      searchNearby: jest.fn().mockResolvedValue(makePois(20))
    };
    const session = createSession();
    const skill = new POISkill(mcp);

    const result = await skill.execute(
      { center: '杭州西湖', keywords: '美食' },
      session
    );

    expect(result.data.type).toBe('poi');
    expect(result.data.results).toHaveLength(10);
    expect(result.data.category).toBe('food');
    expect(result.data.hasMore).toBe(true);
    expect(session.setLastPoiIndex).toHaveBeenCalledWith(10);
    expect(session.setLastPoiResults).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ name: 'P20' })])
    );
    expect(session.setLastPoiResults.mock.calls[0][0]).toHaveLength(20);
  });

  it('结果不足 10 条时 hasMore 为 false', async () => {
    const mcp = {
      geocode: jest.fn().mockResolvedValue({ longitude: 120, latitude: 30 }),
      searchNearby: jest.fn().mockResolvedValue(makePois(6))
    };
    const session = createSession();
    const skill = new POISkill(mcp);

    const result = await skill.execute(
      { center: '杭州西湖', keywords: '景点' },
      session
    );

    expect(result.data.results).toHaveLength(6);
    expect(result.data.category).toBe('sight');
    expect(result.data.hasMore).toBe(false);
  });
});
