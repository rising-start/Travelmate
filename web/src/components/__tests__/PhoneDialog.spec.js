import { describe, it, expect, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import PhoneDialog from '../PhoneDialog.vue';
import { useUiStore } from '../../stores/ui';

describe('PhoneDialog', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('显示电话号码与拨打链接，关闭后消失', async () => {
    const ui = useUiStore();
    ui.showPhoneDialog('13800138000', '测试餐厅');
    const wrapper = mount(PhoneDialog);

    expect(wrapper.find('.phone-dialog-number').text()).toBe('13800138000');
    expect(wrapper.find('.phone-dialog-name').text()).toBe('测试餐厅');
    expect(wrapper.find('.phone-dialog-call').attributes('href')).toBe(
      'tel:13800138000'
    );

    await wrapper.find('.phone-dialog-close').trigger('click');
    expect(ui.phoneDialog).toBeNull();
    expect(wrapper.find('.phone-dialog').exists()).toBe(false);
  });
});
