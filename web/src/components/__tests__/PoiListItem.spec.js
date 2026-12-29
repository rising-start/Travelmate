import { describe, it, expect, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import PoiListItem from '../PoiListItem.vue';
import { useFavoritesStore } from '../../stores/favorites';
import { useUiStore } from '../../stores/ui';

const poi = {
  name: '测试店铺',
  distance: 100,
  address: '地址',
  tel: '18024048993;19157427681',
  type: '餐饮服务',
  lng: 120.1,
  lat: 30.2
};

describe('PoiListItem 收藏与呼叫', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
  });

  it('点击收藏会真正写入收藏 store 并可取消', async () => {
    const wrapper = mount(PoiListItem, { props: { poi } });
    const favorites = useFavoritesStore();
    const ui = useUiStore();

    expect(wrapper.find('.favorite-button').text()).toContain('收藏');
    await wrapper.find('.favorite-button').trigger('click');
    expect(favorites.isFavorite(poi)).toBe(true);
    expect(wrapper.find('.favorite-button').classes()).toContain('favorited');
    expect(ui.toasts.some(t => t.message.includes('已收藏'))).toBe(true);

    await wrapper.find('.favorite-button').trigger('click');
    expect(favorites.isFavorite(poi)).toBe(false);
    expect(wrapper.find('.favorite-button').classes()).not.toContain(
      'favorited'
    );
  });

  it('有电话时点击呼叫弹出电话号码', async () => {
    const wrapper = mount(PoiListItem, { props: { poi } });
    const ui = useUiStore();

    await wrapper.findAll('.action-button')[1].trigger('click');
    expect(ui.phoneDialog).toEqual({ tel: poi.tel, name: poi.name });
  });

  it('无电话时点击呼叫提示且不开弹窗', async () => {
    const wrapper = mount(PoiListItem, {
      props: { poi: { ...poi, tel: '' } }
    });
    const ui = useUiStore();

    await wrapper.findAll('.action-button')[1].trigger('click');
    expect(ui.phoneDialog).toBeNull();
    expect(ui.toasts.some(t => t.message === '暂无联系电话')).toBe(true);
  });
});
