import { http } from '../../utils/http';
import type { Audit, AuditQuery, Page } from '../types';

export function audit() { return http.get<Audit[]>('/api/admin/audit'); }
export function auditSearch(query: AuditQuery = {}) {
  const params = new URLSearchParams();
  if (query.actor) params.set('actor', query.actor);
  if (query.action) params.set('action', query.action);
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.page) params.set('page', String(query.page));
  if (query.size) params.set('size', String(query.size));
  const suffix = params.toString() ? `?${params}` : '';
  return http.get<Page<Audit>>(`/api/admin/audit${suffix}`);
}
