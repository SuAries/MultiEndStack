import { http } from '../../utils/http';
import type { Permission, Role, RoleInput, RoleMenuAssignment, RoleOption } from '../types';

export function roles() { return http.get<Role[]>('/api/admin/roles'); }
export function roleOptions() { return http.get<RoleOption[]>('/api/admin/role-options'); }
export function permissions() { return http.get<Permission[]>('/api/admin/permissions'); }
export function permissionOptions() { return http.get<Permission[]>('/api/admin/permission-options'); }
export function saveRole(id: number | null, input: RoleInput) {
  return id === null ? http.post('/api/admin/roles', input) : http.put(`/api/admin/roles/${id}`, input);
}
export function deleteRole(id: number) { return http.delete(`/api/admin/roles/${id}`); }
export function roleMenus(id: number) { return http.get<RoleMenuAssignment>(`/api/admin/roles/${id}/menus`); }
export function saveRoleMenus(id: number, menuIds: number[], permissions?: string[]) {
  return http.put<void>(`/api/admin/roles/${id}/menus`, { menuIds, ...(permissions ? { permissions } : {}) });
}
