import type { Menu } from '../api';
export const pagePermissions: Record<string, string> = {
  dashboard: 'dashboard:read',
  users: 'users:read',
  roles: 'roles:read',
  menus: 'menus:read',
  departments: 'departments:read',
  'database-settings': 'database:manage',
  'ai-settings': 'ai:read',
  'ai-chat': 'ai:read',
  'ai-studio': 'ai:read',
  observability: 'audit:read',
  'micro-registry': 'menus:read',
  'desktop-diag': 'dashboard:read',
  plugins: 'menus:read',
  webhooks: 'audit:read',
  'message-channels': 'menus:read',
};
export function navigationMenus(
  menus: Menu[],
  can: (permission: string) => boolean,
): (Menu & { depth: number })[] {
  const groups = new Map<number | null, Menu[]>();
  for (const menu of menus) {
    const siblings = groups.get(menu.parentId) ?? [];
    siblings.push(menu);
    groups.set(menu.parentId, siblings);
  }
  const result: (Menu & { depth: number })[] = [];
  const visited = new Set<number>();
  function visit(parent: number | null, depth: number) {
    for (const menu of (groups.get(parent) ?? []).sort(
      (a, b) => a.sortOrder - b.sortOrder || a.id - b.id,
    )) {
      if (visited.has(menu.id)) continue;
      visited.add(menu.id);
      const permission = pagePermissions[menu.pageKey];
      if (
        !menu.visible ||
        (menu.permission && !can(menu.permission)) ||
        (permission && !can(permission))
      )
        continue;
      if (menu.type === 'button') continue;
      // Appearance is opened from the header dock, not the primary sidebar.
      if (menu.pageKey === 'settings') continue;
      if (menu.type === 'directory' && menu.meta?.showParent === false) { visit(menu.id,depth); continue; }
      result.push({ ...menu, depth });
      visit(menu.id, depth + 1);
    }
  }
  visit(null, 0);
  return result;
}

export function menuTitle(menu: Menu): string {
  if(menu.pageKey==='roles' && menu.title==='角色权限') return '角色管理';
  if(menu.pageKey==='menus' && menu.title==='路由与菜单') return '菜单管理';
  return menu.title;
}

/** Known app paths used to distinguish 403 shell titles from true 404s. */
export const knownShellPaths: Record<string, true> = {
  '/dashboard': true,
  '/system/users': true,
  '/system/roles': true,
  '/system/menus': true,
  '/system/departments': true,
  '/system/database': true,
  '/settings': true,
  '/ai/settings': true,
  '/ai/chat': true,
  '/ai/studio': true,
  '/observability': true,
  '/micro-registry': true,
  '/desktop-diag': true,
  '/admin/plugins': true,
  '/admin/webhooks': true,
  '/admin/message-channels': true,
};

export function resolveShellTitle(path: string, activeMenu?: Menu | null): string {
  if (activeMenu) return menuTitle(activeMenu);
  if (path === '/profile') return '个人资料';
  if (path === '/login') return '登录';
  if (path === '/settings') return '页面设置';
  if (path === '/') return '工作台';
  if (knownShellPaths[path]) return '无权访问';
  return '页面不存在';
}
export function visibleNavigation(menus: Menu[], can: (permission:string)=>boolean, closed: number[] = []) {
  const byId=new Map(menus.map(menu=>[menu.id,menu]));
  return navigationMenus(menus,can).filter(menu=>{
    let parent=menu.parentId; const seen=new Set<number>();
    while(parent!=null&&!seen.has(parent)){seen.add(parent);if(closed.includes(parent))return false;parent=byId.get(parent)?.parentId??null;}
    return true;
  });
}
export function safeExternalAddress(value: string | undefined): string | undefined {
  if(!value) return undefined;
  try { const url=new URL(value); if(url.username||url.password||url.hash||!['https:','http:'].includes(url.protocol)) return undefined; if(url.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(url.hostname))return undefined; return url.href; } catch {return undefined;}
}
export function menuDestination(menu: Menu, menus: Menu[]): string {
  if(menu.type!=='directory') return menu.path;
  const redirect=menu.meta?.redirect;
  if(redirect?.startsWith('/')&&!redirect.startsWith('//')&&!/[\\\r\n]/.test(redirect)&&menus.some(item=>item.path===redirect&&item.type!=='button'&&item.type!=='directory')) return redirect;
  const children=menus.filter(item=>item.parentId===menu.id);
  const visited=new Set<number>([menu.id]);
  function find(items:Menu[]):string|undefined {for(const item of items){if(visited.has(item.id)||item.type==='button'||item.type==='external')continue;visited.add(item.id);if(item.type!=='directory')return item.path;const next=find(menus.filter(child=>child.parentId===item.id));if(next)return next;}return undefined;}
  return find(children)??'/profile';
}
