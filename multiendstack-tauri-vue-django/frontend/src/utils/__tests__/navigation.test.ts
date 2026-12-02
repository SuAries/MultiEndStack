import test from 'node:test';
import assert from 'node:assert/strict';
import { navigationMenus } from '@/utils/navigation.ts';
import type { Menu } from '@/api';

test('navigation groups children under their parent with stable sibling ordering', () => {
  const menus: Menu[] = [
    { id: 2, parentId: 1, path: '/system/users', title: '用户', icon: 'users', permission: null, sortOrder: 2, visible: true, pageKey: 'users' },
    { id: 1, parentId: null, path: '/system', title: '系统', icon: 'settings', permission: null, sortOrder: 1, visible: true, pageKey: 'generic' },
    { id: 3, parentId: 1, path: '/system/roles', title: '角色', icon: 'shield', permission: null, sortOrder: 1, visible: true, pageKey: 'roles' },
  ];
  const rows = navigationMenus(menus, () => true);
  assert.deepEqual(
    rows.map((item) => ({ title: item.title, depth: item.depth })),
    [
      { title: '系统', depth: 0 },
      { title: '角色', depth: 1 },
      { title: '用户', depth: 1 },
    ],
  );
});

test('hidden or unauthorized parents do not leak descendants into navigation', () => {
  const menus: Menu[] = [
    { id: 1, parentId: null, path: '/system', title: '系统', icon: 'settings', permission: 'hidden', sortOrder: 1, visible: true, pageKey: 'generic' },
    { id: 2, parentId: 1, path: '/system/users', title: '用户', icon: 'users', permission: null, sortOrder: 1, visible: true, pageKey: 'users' },
  ];
  assert.deepEqual(navigationMenus(menus, () => false), []);
  assert.deepEqual(
    navigationMenus([{ ...menus[0]!, visible: false }, menus[1]!], () => true),
    [],
  );
});
