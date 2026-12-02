import { validPassword } from '../auth';

describe('validation compatibility', () => {
  it('rejects short passwords', () => {
    expect(validPassword('123')).toBe(false);
  });

  it('accepts a password with six UTF-8 characters', () => {
    expect(validPassword('123456')).toBe(true);
  });
});
