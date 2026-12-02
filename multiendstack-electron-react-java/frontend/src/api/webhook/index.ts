import { http } from '../../utils/http';
import type { WebhookView } from '../types';
export function webhooks() { return http.get<{ items: WebhookView[] }>('/api/admin/webhooks'); }
