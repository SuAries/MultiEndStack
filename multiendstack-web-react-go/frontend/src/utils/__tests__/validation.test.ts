import test from 'node:test';
import assert from 'node:assert/strict';
import { validPassword, returnPath } from '@/utils/auth.ts';
test('password length uses UTF-8 byte limit and rejects short passwords', () => {
  assert.equal(validPassword('short'), false);
  assert.equal(validPassword('safe-local-password'), true);
  assert.equal(validPassword('密'.repeat(25)), false);
});
test('login return paths cannot leave the app or loop into login', () => {
  assert.equal(returnPath('//evil.example'), '/dashboard');
  assert.equal(returnPath('/\\evil.example'), '/dashboard');
  assert.equal(returnPath('/login?redirect=/'), '/dashboard');
  assert.equal(returnPath('/system/users?page=2'), '/system/users?page=2');
});
