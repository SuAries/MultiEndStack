import { http } from '../../utils/http';
import type { MessageChannelView } from '../types';
export function messageChannels() {
  return http.get<{ items: MessageChannelView[] }>('/api/admin/message-channels');
}
