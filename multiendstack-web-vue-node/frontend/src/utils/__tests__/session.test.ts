import test from 'node:test';
import assert from 'node:assert/strict';
import { api, type PageSettings } from '@/api';
import { admin, hasSessionHint } from '@/store/session.ts';

test('a delayed account refresh cannot restore a logged-out session', async () => {
  const original = {
    me: api.me,
    menus: api.menus,
    settings: api.settings,
  };
  let release!: (value: { user: { id: string; username: string; displayName: string; email: string; roles: string[]; permissions: string[] } }) => void;
  api.me = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  api.menus = async () => [];
  api.settings = async () =>
    ({ theme: 'light', accent: '#065f46', layout: 'vertical', tags: true, dense: false }) satisfies PageSettings;
  try {
    const pending = admin.refresh();
    admin.clear();
    release({
      user: {
        id: '1',
        username: 'stale',
        displayName: 'Stale',
        email: 'stale@example.test',
        roles: ['admin'],
        permissions: ['users:read'],
      },
    });
    await pending;
    assert.equal(admin.getSnapshot().user, null);
  } finally {
    api.me = original.me;
    api.menus = original.menus;
    api.settings = original.settings;
  }
});

test('markAnonymous marks session ready with null user and clears session hint', () => {
  admin.clear();
  admin.markAnonymous();
  assert.equal(admin.getSnapshot().ready, true);
  assert.equal(admin.getSnapshot().user, null);
  assert.equal(hasSessionHint(), false);
});
