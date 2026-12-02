/** Human-readable labels for audit action codes shown on the dashboard. */
const ACTION_LABELS: Record<string, string> = {
  'auth:login': '登录',
  'auth:logout': '退出登录',
  'users:create': '创建用户',
  'users:update': '更新用户',
  'users:delete': '删除用户',
  'users:roles': '分配用户角色',
  'users:password': '重置用户密码',
  'users:status': '变更用户状态',
  'roles:save': '保存角色',
  'roles:rename': '重命名角色',
  'roles:create': '创建角色',
  'roles:update': '更新角色',
  'roles:delete': '删除角色',
  'roles:menus': '配置角色菜单',
  'menus:save': '保存菜单',
  'menus:create': '创建菜单',
  'menus:update': '更新菜单',
  'menus:delete': '删除菜单',
  'departments:save': '保存部门',
  'departments:create': '创建部门',
  'departments:update': '更新部门',
  'departments:delete': '删除部门',
  'sessions:revoke': '强制下线会话',
  'ai:create': '创建 AI 配置',
  'ai:update': '更新 AI 配置',
  'ai:delete': '删除 AI 配置',
  'ai:activate': '切换活动 AI 配置',
  'ai:chat': 'AI 对话',
  'ai:settings': 'AI 配置',
  'ai-studio:prompt:create': '创建 Prompt 模板',
  'ai-studio:prompt:update': '更新 Prompt 模板',
  'ai-studio:prompt:delete': '删除 Prompt 模板',
  'ai-studio:knowledge:create': '添加知识库挂载',
  'ai-studio:knowledge:delete': '删除知识库挂载',
  'ai-studio:call:create': '记录 AI 调用',
  'settings:update': '更新页面设置',
  'profile:update': '更新个人资料',
  'profile:password': '修改密码',
};

export function auditActionLabel(action: string): string {
  const key = action.trim();
  if (!key) return '未知操作';
  return ACTION_LABELS[key] ?? key.replace(/:/g, ' · ');
}

export function auditTargetLabel(target: string): string {
  const value = target.trim();
  if (!value) return '—';
  if (/^\d+$/.test(value)) return `ID ${value}`;
  return value;
}
