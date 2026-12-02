import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { render, screen } from '@testing-library/vue';
import { defineComponent, h } from 'vue';
import { createKit } from '../factory';

describe('UiSelect accessibility (Vue Test Utils + Testing Library + MSW)', () => {
  it('propagates aria-label to inner combobox input for Element Plus', () => {
    const FakeElSelect = defineComponent({
      props: { ariaLabel: String },
      setup(props) {
        return () =>
          h('div', { class: 'el-select' }, [
            h('input', { role: 'combobox', 'aria-label': props.ariaLabel || undefined }),
          ]);
      },
    });
    const Stub = defineComponent({ render: () => h('div') });
    const { UiSelect } = createKit('element-plus', {
      Button: Stub,
      Input: Stub,
      Select: FakeElSelect,
      Table: Stub,
    });

    const wrapper = mount(UiSelect, {
      props: {
        modelValue: '',
        options: [
          { label: '全部', value: '' },
          { label: '正常', value: 'active' },
        ],
      },
      attrs: { 'aria-label': '筛选状态' },
    });

    const combobox = wrapper.find('input[role="combobox"]');
    expect(combobox.exists()).toBe(true);
    expect(combobox.attributes('aria-label')).toBe('筛选状态');
  });

  it('exposes accessible combobox name via Testing Library queries', () => {
    const UnlabeledSelect = defineComponent({
      setup() {
        return () => h('div', { class: 'custom-select' }, [h('input', { role: 'combobox' })]);
      },
    });
    const Stub = defineComponent({ render: () => h('div') });
    const { UiSelect } = createKit('ant-design', {
      Button: Stub,
      Input: Stub,
      Select: UnlabeledSelect,
      Table: Stub,
    });

    render(UiSelect, {
      props: {
        modelValue: '',
        options: [{ label: '全部', value: '' }],
      },
      attrs: { 'aria-label': '筛选状态' },
    });

    expect(screen.getByRole('combobox', { name: '筛选状态' })).toBeInTheDocument();
  });

  it('keeps Element Plus popper inside modal accessibility tree with teleported=false by default', () => {
    let receivedTeleported: unknown;
    const SpyElSelect = defineComponent({
      props: { teleported: { type: Boolean, default: true } },
      setup(props, { slots }) {
        receivedTeleported = props.teleported;
        return () =>
          h('div', { class: 'el-select', 'data-teleported': String(props.teleported) }, [
            h('input', { role: 'combobox' }),
            slots.default?.(),
          ]);
      },
    });
    const SpyOption = defineComponent({
      props: { label: String, value: String },
      setup(props) {
        return () => h('div', { role: 'option' }, props.label);
      },
    });
    const Stub = defineComponent({ render: () => h('div') });
    const { UiSelect } = createKit('element-plus', {
      Button: Stub,
      Input: Stub,
      Select: SpyElSelect,
      Option: SpyOption,
      Table: Stub,
    });

    const wrapper = mount(UiSelect, {
      props: {
        modelValue: 'a',
        options: [{ label: '模型 A', value: 'a' }],
      },
      attrs: { 'aria-label': '默认模型' },
    });

    expect(receivedTeleported).toBe(false);
    expect(wrapper.find('.el-select').attributes('data-teleported')).toBe('false');
    expect(wrapper.find('[role="option"]').text()).toBe('模型 A');
  });

  it('intercepts API requests with MSW server', async () => {
    const response = await fetch('http://localhost/api/auth/csrf');
    expect(response.ok).toBe(true);
    const payload = (await response.json()) as { token: string };
    expect(payload.token).toBe('test-csrf-token');
  });
});
