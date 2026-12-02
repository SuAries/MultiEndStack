import { http, HttpResponse } from 'msw';

export const handlers = [
  http.get('*/api/auth/csrf', () => HttpResponse.json({ token: 'test-csrf-token' })),
  http.get('*/api/auth/me', () =>
    HttpResponse.json({
      user: {
        id: 1,
        username: 'admin',
        displayName: '系统管理员',
        email: 'admin@multiendstack.local',
        roles: ['admin'],
        permissions: ['system:user:read', 'system:user:write'],
      },
    }),
  ),
  http.post('*/api/auth/login', () =>
    HttpResponse.json({
      ok: true,
      user: { id: 1, username: 'admin', displayName: '系统管理员' },
    }),
  ),
  http.get('*/api/system/users', () =>
    HttpResponse.json({
      items: [
        {
          id: 1,
          username: 'admin',
          displayName: '系统管理员',
          email: 'admin@multiendstack.local',
          status: 'active',
          roles: ['admin'],
        },
      ],
      total: 1,
      page: 1,
      pageSize: 10,
    }),
  ),
];
