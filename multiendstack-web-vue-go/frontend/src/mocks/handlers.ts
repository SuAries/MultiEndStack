import { http, HttpResponse } from 'msw';

export const handlers = [
  http.get('/api/auth/me', () =>
    HttpResponse.json({ id: 1, username: 'admin', displayName: '系统管理员', enabled: true }),
  ),
  http.get('/api/admin/users', () =>
    HttpResponse.json({ items: [], total: 0, page: 1, size: 10 }),
  ),
];
