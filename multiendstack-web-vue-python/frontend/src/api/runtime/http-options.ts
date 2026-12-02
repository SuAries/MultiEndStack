import type { HttpOptions } from '@/lib/runtime';

/** Web default — desktop / micro-child overlays replace this file. */
export const runtimeHttpOptions: Pick<HttpOptions, 'baseUrl' | 'fetch' | 'credentials'> = {};
