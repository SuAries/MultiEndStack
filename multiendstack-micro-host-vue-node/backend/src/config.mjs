/** Shared constants and environment configuration. */
const permissionRows = [
  ['dashboard:read', '查看工作台', '工作台'], ['users:read', '查看用户', '用户管理'],
  ['users:write', '新增与编辑用户', '用户管理'], ['users:delete', '删除用户', '用户管理'],
  ['roles:read', '查看角色权限', '角色权限'], ['roles:write', '配置角色权限', '角色权限'],
  ['roles:delete', '删除角色', '角色权限'], ['menus:read', '查看路由与菜单', '路由菜单'],
  ['menus:write', '配置路由与菜单', '路由菜单'], ['menus:delete', '删除路由与菜单', '路由菜单'],
  ['audit:read', '查看操作记录', '操作审计'],
  ['sessions:read', '查看在线会话', '可观测'], ['sessions:write', '强制下线会话', '可观测'],
  ['departments:read','查看部门','部门管理'], ['departments:write','配置部门','部门管理'], ['departments:delete','删除部门','部门管理'],
  ['ai:read', '查看 AI 接口', 'AI 接口'], ['ai:write', '配置 AI 接口', 'AI 接口'],
];
const PERMISSIONS = permissionRows.map(([code, name, module]) => ({ code, name, module }));
const CODES = permissionRows.map(([code]) => code);
const PAGES = ['dashboard', 'users', 'roles', 'menus', 'settings', 'profile', 'generic', 'departments', 'ai-settings', 'ai-chat', 'observability', 'micro-registry', 'desktop-diag', 'ai-studio', 'plugins', 'webhooks', 'message-channels'];
const AI_ENVIRONMENTS = new Set(['personal', 'company', 'testing', 'production']);
const ICONS = ['home', 'users', 'shield', 'layers', 'monitor', 'settings', 'file', 'chart', 'folder', 'chat'];
const DEFAULT_SETTINGS = { theme: 'light', accent: '#10b981', layout: 'vertical', tags: true, dense: false };
const COOKIE_NAME = process.env.MULTIENDSTACK_COOKIE_NAME ?? 'JSESSIONID';
if (!/^[A-Za-z0-9_-]{1,80}$/.test(COOKIE_NAME)) throw new Error('MULTIENDSTACK_COOKIE_NAME is invalid');
const SESSION_TTL = 2 * 60 * 60 * 1000;
const token = () => randomBytes(32).toString('hex');

export { permissionRows, PERMISSIONS, CODES, PAGES, AI_ENVIRONMENTS, ICONS, DEFAULT_SETTINGS, COOKIE_NAME, SESSION_TTL };
