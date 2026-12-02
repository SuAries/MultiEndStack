import { createRouter } from 'vue-router';
import { admin, hasSessionHint, safeReturnPath } from '@/store/session';
import { createAppHistory } from './history';
let bootstrap: Promise<void> | undefined;
export const router = createRouter({
  history: createAppHistory(),
  routes: [
    { path: '/login', component: () => import('@/views/login/index.vue') },
    {
      path: '/',
      component: () => import('@/layout/AdminLayout.vue'),
      children: [{ path: ':pathMatch(.*)*', component: () => import('@/layout/AdminView.vue') }],
    },
  ],
});
router.beforeEach(async (to) => {
  if (!admin.getSnapshot().ready) {
    if (to.path === '/login' && !hasSessionHint()) {
      admin.markAnonymous();
    } else {
      bootstrap ??= admin.bootstrap().catch(() => {
        bootstrap = undefined;
      });
      await bootstrap;
    }
  }
  const user = admin.getSnapshot().user;
  if (!user && to.path !== '/login') return { path: '/login', query: { redirect: to.fullPath } };
  if (user && to.path === '/login')
    return safeReturnPath(typeof to.query.redirect === 'string' ? to.query.redirect : null);
  if (user && to.path === '/')
    return admin.getSnapshot().menus.find((menu) => menu.visible)?.path ?? '/profile';
});
