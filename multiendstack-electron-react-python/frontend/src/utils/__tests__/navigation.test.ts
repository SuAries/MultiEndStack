import test from 'node:test';
import assert from 'node:assert/strict';
import { navigationMenus } from '@/utils/navigation.ts';
import type { Menu } from '@/api';
const menu = (
  id: number,
  parentId: number | null,
  sortOrder: number,
  permission: string | null = null,
  visible = true,
): Menu => ({
  id,
  parentId,
  sortOrder,
  permission,
  visible,
  path: '/test-' + id,
  title: 'Menu ' + id,
  icon: 'file',
  pageKey: 'generic',
});
test('navigation groups children under their parent with stable sibling ordering', () => {
  const result = navigationMenus(
    [menu(2, null, 20), menu(3, 1, 100), menu(1, null, 10)],
    () => true,
  );
  assert.deepEqual(
    result.map((item) => [item.id, item.depth]),
    [
      [1, 0],
      [3, 1],
      [2, 0],
    ],
  );
});
test('hidden or unauthorized parents do not leak descendants into navigation', () => {
  const result = navigationMenus(
    [menu(1, null, 10, 'restricted'), menu(2, 1, 1), menu(3, null, 20, null, false), menu(4, 3, 1)],
    () => false,
  );
  assert.deepEqual(result, []);
});
