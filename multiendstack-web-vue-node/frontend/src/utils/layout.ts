import { createVault } from '@/lib/kit';

// Only non-sensitive shell preferences are stored locally. Sessions and RBAC
// always come from the server; user-specific appearance remains in the API.
export function readSidebarCollapsed(): boolean {
  try { return createVault(localStorage, 'multiendstack:shell:').read<boolean>('collapsed', false) === true; }
  catch { return false; }
}
export function writeSidebarCollapsed(value: boolean): void {
  try { createVault(localStorage, 'multiendstack:shell:').write('collapsed', value); }
  catch { /* Private browsing may disable storage; the current session still works. */ }
}
export async function toggleFullscreen(): Promise<void> {
  if (document.fullscreenElement) await document.exitFullscreen();
  else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
  else throw new Error('当前环境不支持全屏，请使用浏览器或系统的全屏功能。');
}
export interface PageVisit { path: string; title: string; fixed?: boolean }
export function visitPage(previous: PageVisit[], path: string, title: string, fixed = false): PageVisit[] {
  const existing = previous.find(item => item.path === path);
  if (existing?.title === title && !!existing.fixed === fixed) return previous;
  let next = [...previous.filter((item) => item.path !== path), { path, title, ...(fixed ? { fixed: true } : {}) }];
  while (next.length > 12) {
    const removable = next.findIndex((item) => !item.fixed && item.path !== path);
    if (removable < 0) break;
    next = next.filter((_, index) => index !== removable);
  }
  return next.length > 12 ? next.slice(-12) : next;
}
export function closeVisit(visits: PageVisit[], path: string, current: string): { visits: PageVisit[]; next: string } {
  if(visits.some(item=>item.path===path && item.fixed)) return {visits,next:current};
  const index = visits.findIndex(item => item.path === path);
  const remaining = visits.filter(item => item.path !== path);
  return { visits: remaining, next: path !== current ? current : (remaining[Math.max(0,index - 1)]?.path ?? '/') };
}
