import { http } from '../../utils/http';
export function copilotChat(body: { message: string }) {
  return http.post<{ reply: string; latencyMs: number }>('/api/me/copilot/chat', body);
}
