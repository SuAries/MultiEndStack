import { http } from '../../utils/http';
import type { SessionRow } from '../types';
export function sessions() { return http.get<{ items: SessionRow[] }>('/api/admin/sessions'); }
export function revokeSession(id: string) {
  return http.delete<void>(`/api/admin/sessions/${encodeURIComponent(id)}`);
}
