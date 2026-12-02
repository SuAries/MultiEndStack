import { http } from '../../utils/http';
import type { Menu, MenuInput } from '../types';

export function allMenus() { return http.get<Menu[]>('/api/admin/menus'); }
export function saveMenu(id: number | null, input: MenuInput) {
  return id === null ? http.post('/api/admin/menus', input) : http.put(`/api/admin/menus/${id}`, input);
}
export function deleteMenu(id: number) { return http.delete(`/api/admin/menus/${id}`); }
