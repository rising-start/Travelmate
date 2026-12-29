import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

const mocks = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: mocks.push })
}));

import ChatHeader from '../ChatHeader.vue';

describe('ChatHeader 搜索入口', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    mocks.push.mockReset();
  });

  it('输入关键词回车跳转 /search 并携带 keyword', async () => {
    const wrapper = mount(ChatHeader);
    const input = wrapper.find('.header-search-input');
    await input.setValue('火锅');
    await input.trigger('keyup.enter');
    expect(mocks.push).toHaveBeenCalledWith({
      path: '/search',
      query: { keyword: '火锅' }
    });
  });

  it('空关键词点击搜索跳转 /search 不带 query', async () => {
    const wrapper = mount(ChatHeader);
    await wrapper.find('.header-search-button').trigger('click');
    expect(mocks.push).toHaveBeenCalledWith({ path: '/search' });
  });
});
