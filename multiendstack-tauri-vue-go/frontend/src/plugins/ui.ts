import type { App } from 'vue';
import { installUi as install } from '@/ui';

export function installUi(app: App): void {
  install(app);
}
