import { http } from '../../utils/http';
import type { PluginView } from '../types';
export function plugins() { return http.get<{ items: PluginView[] }>('/api/admin/plugins'); }
