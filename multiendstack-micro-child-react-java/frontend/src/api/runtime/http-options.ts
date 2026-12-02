import type { HttpOptions } from '@/lib/runtime';
import { microHttp } from '../../micro/child';

export const runtimeHttpOptions: Pick<HttpOptions, 'baseUrl' | 'fetch' | 'credentials'> = {
  ...microHttp,
};
