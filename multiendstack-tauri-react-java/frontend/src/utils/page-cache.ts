import type { Menu } from '../api';

export const PAGE_CACHE_LIMIT = 8;

export function keepAlivePaths(menus: Menu[], path: string): string[] {
  const menu = menus.find((item) => item.path === path && item.type !== 'button');
  if (!menu?.meta?.keepAlive || menu.type === 'directory' || menu.type === 'button') return [];
  return [path];
}

export function rememberCachedPath(previous: string[], path: string, enabled: boolean): string[] {
  if (!enabled) return previous.filter((item) => item !== path);
  const next = [path, ...previous.filter((item) => item !== path)];
  return next.slice(0, PAGE_CACHE_LIMIT);
}

export function pruneCachedPaths(
  cached: string[],
  menus: Menu[],
  canVisit: (path: string) => boolean,
): string[] {
  return cached.filter((path) => path === '/profile' || (menus.some((menu) => menu.path === path) && canVisit(path)));
}
