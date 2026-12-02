import { http } from '../../utils/http';
import type { Dashboard } from '../types';
export function dashboard() { return http.get<Dashboard>('/api/admin/dashboard'); }
