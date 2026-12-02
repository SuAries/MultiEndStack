import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { createKit } from '../factory';

describe('UiSelect accessibility (Testing Library + MSW)', () => {
  it('syncs aria-label onto unlabeled inner combobox element', () => {
    const UnlabeledSelect = () =>
      h('div', { className: 'custom-select' }, h('input', { role: 'combobox' }));
    const Stub = () => h('div');
    const { UiSelect } = createKit('ant-design', {
      Button: Stub,
      Input: Stub,
      Select: UnlabeledSelect,
      Table: Stub,
    });

    render(
      h(UiSelect, {
        value: '',
        options: [{ label: '全部', value: '' }],
        onChange: () => {},
        'aria-label': '筛选状态',
      }),
    );

    expect(screen.getByRole('combobox', { name: '筛选状态' })).toBeInTheDocument();
  });

  it('intercepts API requests with MSW server', async () => {
    const response = await fetch('http://localhost/api/auth/csrf');
    expect(response.ok).toBe(true);
    const payload = (await response.json()) as { token: string };
    expect(payload.token).toBe('test-csrf-token');
  });
});
