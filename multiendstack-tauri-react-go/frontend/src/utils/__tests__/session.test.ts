import test from 'node:test';
import assert from 'node:assert/strict';
import { api, type PageSettings } from '@/api';
import { admin, hasSessionHint } from '@/store/session.ts';
test('a delayed account refresh cannot restore a logged-out session', async () => {
  const original = { me: api.me, menus: api.menus, settings: api.settings };
  let finish!: (settings: PageSettings) => void;
  api.me = async () => ({
    user: {
      id: 'qa',
      username: 'qa',
      displayName: '测试',
      email: 'qa@example.test',
      roles: ['viewer'],
      permissions: ['users:read'],
    },
  });
  api.menus = async () => [];
  api.settings = () =>
    new Promise<PageSettings>((resolve) => {
      finish = resolve;
    });
  try {
    admin.clear();
    const pending = admin.refresh();
    await new Promise((resolve) => setImmediate(resolve));
    admin.clear();
    finish({ theme: 'dark', accent: '#065f46', layout: 'vertical', tags: false, dense: true });
    await pending;
    assert.equal(admin.getSnapshot().user, null);
    assert.equal(admin.getSnapshot().settings.theme, 'light');
    assert.deepEqual(admin.getSnapshot().menus, []);
  } finally {
    Object.assign(api, original);
    admin.clear();
  }
});

test('markAnonymous marks session ready with null user and clears session hint', () => {
  admin.clear();
  admin.markAnonymous();
  assert.equal(admin.getSnapshot().ready, true);
  assert.equal(admin.getSnapshot().user, null);
  assert.equal(hasSessionHint(), false);
});
