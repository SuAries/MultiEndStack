import type { Department, UserInput, UserRow } from '../api';

export const avatarIds = Array.from({ length: 12 }, (_, index) => `avatar-${index + 1}`);
export function avatarUrl(value?: string) { return `/assets/avatars/${avatarIds.includes(value ?? '') ? value : 'avatar-1'}.svg`; }
export function protectedUser(user: UserRow, currentId?: string) { return user.roles.includes('admin') || String(user.id) === currentId; }
export function newUser(): UserInput { return { username: '', displayName: '', email: '', phone: '', gender: 'unknown', deptId: null, avatar: 'avatar-1', remark: '', password: '', enabled: true, roles: ['viewer'] }; }
export function normalizeAvatar(value?: string | null): string {
  return avatarIds.includes(value ?? '') ? (value as string) : 'avatar-1';
}
const genders = new Set(['unknown', 'male', 'female']);
export function editUser(user: UserRow): UserInput {
  return {
    username: user.username,
    displayName: user.displayName,
    email: user.email,
    phone: user.phone ?? '',
    gender: genders.has(user.gender ?? '') ? (user.gender as UserInput['gender']) : 'unknown',
    deptId: user.deptId ?? null,
    remark: user.remark ?? '',
    avatar: normalizeAvatar(user.avatar),
    enabled: user.enabled,
    roles: [...user.roles],
  };
}
export function prepareUserInput(form: UserInput): UserInput {
  const payload: UserInput = {
    username: form.username,
    displayName: form.displayName.trim(),
    email: form.email.trim(),
    phone: form.phone ?? '',
    gender: genders.has(form.gender ?? '') ? (form.gender as UserInput['gender']) : 'unknown',
    deptId: form.deptId ?? null,
    remark: form.remark ?? '',
    avatar: normalizeAvatar(form.avatar),
    enabled: !!form.enabled,
    roles: [...form.roles],
  };
  if (form.password) payload.password = form.password;
  return payload;
}
export function userValidation(form: UserInput, creating: boolean): string {
  if (!/^[a-zA-Z][a-zA-Z0-9_.-]{2,63}$/.test(form.username) || !form.displayName.trim() || form.displayName.length > 80 || !/^\S+@\S+\.\S+$/.test(form.email) || !form.roles.length) return '请填写有效账号、昵称、邮箱，并选择至少一个角色';
  if ((form.phone?.length ?? 0) > 32 || (form.remark?.length ?? 0) > 500) return '手机号最多 32 个字符，备注最多 500 个字符';
  if (form.avatar && !avatarIds.includes(form.avatar)) return '请选择一个有效头像';
  if (creating && (!form.password || Array.from(form.password).length < 6 || new TextEncoder().encode(form.password).length > 72)) return '密码至少 6 个字符，UTF-8 编码最多 72 字节';
  return '';
}
export function descendantIds(items: Department[], parent: number): Set<number> {
  const result = new Set([parent]);
  for (let changed = true; changed;) { changed = false; for (const item of items) if (item.parentId !== null && result.has(item.parentId) && !result.has(item.id)) { result.add(item.id); changed = true; } }
  return result;
}
export function departmentRows(items: Department[], query = '', collapsed = new Set<number>()): (Department & { depth: number; hasChildren: boolean })[] {
  const ids = new Set(items.map(item => item.id));
  const matching = new Set<number>();
  for (const item of items.filter(value => value.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))) {
    let current: Department | undefined = item;
    const seen = new Set<number>();
    while (current && !seen.has(current.id)) { seen.add(current.id); matching.add(current.id); current = items.find(value => value.id === current!.parentId); }
  }
  const result: (Department & { depth: number; hasChildren: boolean })[] = [];
  const visited = new Set<number>();
  function visit(item: Department, depth: number) {
    if (visited.has(item.id) || !matching.has(item.id)) return;
    visited.add(item.id);
    const children = items.filter(value => value.parentId === item.id).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    result.push({ ...item, depth, hasChildren: children.length > 0 });
    if (query || !collapsed.has(item.id)) for (const child of children) visit(child, depth + 1);
  }
  for (const item of items.filter(value => value.parentId === null || !ids.has(value.parentId)).sort((a,b) => a.sortOrder - b.sortOrder || a.id-b.id)) visit(item, 0);
  // Defensive handling for imported cyclic data; every row stays inspectable once.
  if (!collapsed.size) for (const item of items) if (!visited.has(item.id)) visit(item, 0);
  return result;
}
export function departmentOptions(items: Department[], excluded?: number) {
  const blocked = excluded === undefined ? new Set<number>() : descendantIds(items, excluded);
  return [{ label: '无上级部门', value: '' }, ...departmentRows(items).filter(item => !blocked.has(item.id)).map(item => ({ label: '　'.repeat(item.depth) + item.name, value: String(item.id) }))];
}
