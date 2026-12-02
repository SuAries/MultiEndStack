import type { HttpOptions } from '@/lib/runtime';
import { desktopFetch } from '../../desktop/transport';

export const runtimeHttpOptions: Pick<HttpOptions, 'baseUrl' | 'fetch' | 'credentials'> = {
  baseUrl: 'http://multiendstack.desktop',
  fetch: desktopFetch,
};
