import test from 'node:test';
import assert from 'node:assert/strict';
import { validPassword, returnPath } from '@/utils/auth.ts';

test('password length uses UTF-8 byte limit and rejects short passwords', () => {
  assert.equal(validPassword('12345'), false);
  assert.equal(validPassword('123456'), true);
  assert.equal(validPassword('一二三四五六'), true);
  assert.equal(validPassword('a'.repeat(72)), true);
  assert.equal(validPassword('a'.repeat(73)), false);
});

test('login return paths cannot leave the app or loop into login', () => {
  assert.equal(returnPath(null), '/dashboard');
  assert.equal(returnPath('/dashboard'), '/dashboard');
  assert.equal(returnPath('https://evil.example/phish'), '/dashboard');
  assert.equal(returnPath('/login'), '/dashboard');
  assert.equal(returnPath('//evil.example'), '/dashboard');
});
