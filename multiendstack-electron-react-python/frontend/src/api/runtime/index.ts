import { createRuntime } from '@/lib/runtime';
import {
  clearCsrfToken,
  getCsrfToken,
  http,
  onUnauthorized as bindUnauthorized,
  setCsrfToken,
} from '../../utils/http';
import { runtimeHttpOptions } from './http-options';

let unauthorized: (() => void) | undefined;

export function onUnauthorized(listener: () => void) {
  unauthorized = listener;
}

export const runtime = createRuntime({
  http: {
    ...runtimeHttpOptions,
    csrfHeader: 'X-CSRF-TOKEN',
    csrfToken: () => getCsrfToken() || undefined,
    onUnauthorized: () => {
      runtime.session.clear();
      clearCsrfToken();
      unauthorized?.();
    },
  },
});

bindUnauthorized(() => {
  runtime.session.clear();
  clearCsrfToken();
  unauthorized?.();
});

export async function refreshCsrf() {
  const result = await http.get<{ token: string }>('/api/auth/csrf');
  setCsrfToken(result.token);
}
