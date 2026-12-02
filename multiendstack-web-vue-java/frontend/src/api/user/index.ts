import { http } from '../../utils/http';
import type { Page, UserInput, UserRow } from '../types';

export function users(
  q = '',
  enabled = '',
  page = 1,
  filters: { phone?: string; deptId?: number | null; size?: number } = {},
) {
  return http.get<Page<UserRow>>(
    `/api/admin/users?${new URLSearchParams({
      q,
      ...(enabled ? { enabled } : {}),
      page: String(page),
      size: String(filters.size ?? 10),
      ...(filters.phone ? { phone: filters.phone } : {}),
      ...(filters.deptId != null ? { deptId: String(filters.deptId) } : {}),
    })}`,
  );
}

export function saveUser(id: number | null, input: UserInput) {
  return id === null ? http.post('/api/admin/users', input) : http.put(`/api/admin/users/${id}`, input);
}

export function deleteUser(id: number) {
  return http.delete(`/api/admin/users/${id}`);
}

export function assignUserRoles(id: number, roles: string[]) {
  return http.put<void>(`/api/admin/users/${id}/roles`, { roles });
}

export function resetUserPassword(id: number, newPassword: string) {
  return http.put<void>(`/api/admin/users/${id}/password`, { newPassword });
}

export function setUserEnabled(id: number, enabled: boolean) {
  return http.put<void>(`/api/admin/users/${id}/status`, { enabled });
}

export function deleteUsers(ids: number[]) {
  return http.post<void>('/api/admin/users/batch-delete', { ids });
}
