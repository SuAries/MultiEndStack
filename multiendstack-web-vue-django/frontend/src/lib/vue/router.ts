import { createRouter, createWebHistory, type RouterHistory, type RouteRecordRaw } from 'vue-router';
import type { MultiEndStackRuntime } from '../runtime/index';
export interface RouteAccess { requiresAuth?: boolean; permissions?: readonly string[] }
export function createMultiEndStackRouter(options: { runtime: MultiEndStackRuntime; routes: RouteRecordRaw[]; history?: RouterHistory; loginPath?: string; forbiddenPath?: string }) {
  const router = createRouter({ history: options.history ?? createWebHistory(), routes: options.routes });
  router.beforeEach(to => {
    const records = to.matched.map(record => record.meta as RouteAccess);
    const access = { requiresAuth: records.some(record => record.requiresAuth), permissions: records.flatMap(record => record.permissions ?? []) };
    if (access.requiresAuth && !options.runtime.session.getSnapshot().authenticated) return { path: options.loginPath ?? '/login', query: { redirect: to.fullPath } };
    if (access.permissions?.length && !options.runtime.session.can(access.permissions)) return options.forbiddenPath ?? '/forbidden';
    return true;
  });
  const install = router.install;
  router.install = app => {
    install(app);
    const stop = options.runtime.session.subscribe(() => {
      const records = router.currentRoute.value.matched.map(record => record.meta as RouteAccess);
      const access = { requiresAuth: records.some(record => record.requiresAuth), permissions: records.flatMap(record => record.permissions ?? []) };
      if (access.requiresAuth && !options.runtime.session.getSnapshot().authenticated) void router.replace(options.loginPath ?? '/login').catch(() => {});
      else if (access.permissions?.length && !options.runtime.session.can(access.permissions)) void router.replace(options.forbiddenPath ?? '/forbidden').catch(() => {});
    });
    app.onUnmount(stop);
  };
  return router;
}
export { RouterLink, RouterView, createMemoryHistory, createWebHistory, useRoute, useRouter } from 'vue-router';
export type { RouteRecordRaw } from 'vue-router';
