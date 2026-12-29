import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

const mocks = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push })
}));

import PoiCard from '../PoiCard.vue';

function makePois(count) {
  return Array.from({ length: count }, (_, i) => ({
    name: `P${i + 1}`,
    distance: (i + 1) * 10,
    address: 'addr',
    tel: '',
    type: '',
    lng: 120,
    lat: 30
  }));
}

describe('PoiCard', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mocks.push.mockReset();
  });

  it('最多渲染前 10 条并显示查看更多按钮', async () => {
    const wrapper = mount(PoiCard, {
      props: {
        data: {
          center: '西湖',
          keywords: '美食',
          category: 'food',
          hasMore: true,
          results: makePois(15)
        }
      }
    });

    expect(wrapper.findAll('.poi-card')).toHaveLength(10);
    const btn = wrapper.find('.poi-more-button');
    expect(btn.exists()).toBe(true);
    await btn.trigger('click');
    expect(mocks.push).toHaveBeenCalledWith({
      path: '/search/more',
      query: { center: '西湖', keyword: '美食', category: 'food' }
    });
  });

  it('hasMore 为 false 时不显示查看更多按钮', () => {
    const wrapper = mount(PoiCard, {
      props: {
        data: {
          center: '西湖',
          keywords: '美食',
          category: 'food',
          hasMore: false,
          results: makePois(6)
        }
      }
    });

    expect(wrapper.findAll('.poi-card')).toHaveLength(6);
    expect(wrapper.find('.poi-more-button').exists()).toBe(false);
  });

  it('无结果时不显示查看更多按钮', () => {
    const wrapper = mount(PoiCard, {
      props: { data: { center: '西湖', keywords: '美食', results: [] } }
    });

    expect(wrapper.find('.poi-more-button').exists()).toBe(false);
  });
});
