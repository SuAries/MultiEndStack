import { describe, expect, it } from '@jest/globals';

describe('Jest suite smoke check', () => {
  it('runs isolated ESM unit assertions cleanly', () => {
    const statusOptions = [
      { label: '全部', value: '' },
      { label: '正常', value: 'active' },
      { label: '停用', value: 'disabled' },
    ];
    expect(statusOptions).toHaveLength(3);
    expect(statusOptions[1].value).toBe('active');
  });
});
