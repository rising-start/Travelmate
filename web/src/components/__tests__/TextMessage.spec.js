import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import TextMessage from '../TextMessage.vue';

describe('TextMessage 安全渲染', () => {
  it('将 HTML 标签作为纯文本转义，不解析为元素', () => {
    const wrapper = mount(TextMessage, {
      props: { content: '<img src=x onerror=alert(1)> 你好' }
    });
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.text()).toContain('<img src=x onerror=alert(1)> 你好');
  });

  it('将 - 开头的行渲染为列表项且保留文本安全', () => {
    const wrapper = mount(TextMessage, {
      props: { content: '建议：\n- 带伞 <script>\n- 穿外套' }
    });
    const items = wrapper.findAll('li');
    expect(items).toHaveLength(2);
    expect(items[0].text()).toBe('带伞 <script>');
    expect(wrapper.find('script').exists()).toBe(false);
  });
});
