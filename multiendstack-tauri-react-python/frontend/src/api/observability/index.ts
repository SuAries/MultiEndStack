import { http } from '../../utils/http';
import type { ObservabilityHealth } from '../types';
export function observabilityHealth() {
  return http.get<ObservabilityHealth>('/api/admin/observability/health');
}
