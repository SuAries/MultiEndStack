import { http, clearCsrfToken } from '../../utils/http';
import { refreshCsrf, runtime } from '../runtime';
import type { AdminUser, SsoProviderView } from '../types';

export async function login(username: string, password: string) {
  await refreshCsrf();
  await http.post('/api/auth/login', { username, password });
  await refreshCsrf();
}

export async function logout() {
  try {
    await http.post('/api/auth/logout');
  } finally {
    clearCsrfToken();
    runtime.session.clear();
  }
}

export function me() {
  return http.get<{ user: AdminUser }>('/api/auth/me');
}

export function ssoProviders() {
  return http.get<{ items: SsoProviderView[] }>('/api/auth/sso/providers');
}
