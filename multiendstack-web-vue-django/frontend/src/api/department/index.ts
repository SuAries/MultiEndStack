import { http } from '../../utils/http';
import type { Department, DepartmentInput } from '../types';

export function departments() { return http.get<Department[]>('/api/admin/departments'); }
export function departmentOptions() { return http.get<Department[]>('/api/admin/department-options'); }
export function saveDepartment(id: number | null, input: DepartmentInput) {
  return id === null ? http.post('/api/admin/departments', input) : http.put<void>(`/api/admin/departments/${id}`, input);
}
export function deleteDepartment(id: number) { return http.delete<void>(`/api/admin/departments/${id}`); }
