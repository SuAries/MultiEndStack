/** Stage C/D contract helpers (default off). */
import { now } from './errors.mjs';
import { aiProfilesView } from './service.mjs';

export function pluginsEnabled() {
  return process.env.MULTIENDSTACK_FEATURE_PLUGINS === 'true';
}
export function webhooksEnabled() {
  return process.env.MULTIENDSTACK_FEATURE_WEBHOOKS === 'true';
}
export function messageChannelEnabled() {
  return process.env.MULTIENDSTACK_FEATURE_MESSAGE_CHANNEL === 'true';
}
export function ssoEnabled() {
  return process.env.MULTIENDSTACK_FEATURE_SSO === 'true';
}
export function copilotEnabled() {
  return process.env.MULTIENDSTACK_FEATURE_COPILOT === 'true';
}

export function adminPlugins() {
  if (!pluginsEnabled()) return { items: [] };
  return {
    items: [
      { id: 'audit-bridge', name: '审计桥接插件', enabled: true, version: '0.1.0' },
      { id: 'menu-sync', name: '菜单同步插件', enabled: false, version: '0.0.9' },
    ],
  };
}

export function adminWebhooks() {
  if (!webhooksEnabled()) return { items: [] };
  return {
    items: [
      { id: 'user-created', name: '用户创建通知', enabled: true, version: '1.0.0' },
      { id: 'audit-export', name: '审计导出钩子', enabled: false, version: '0.2.0' },
    ],
  };
}

export function adminMessageChannels() {
  if (!messageChannelEnabled()) return { items: [] };
  return {
    items: [
      { id: 'in-app', name: '站内信', enabled: true, provider: 'internal' },
      { id: 'sms-demo', name: '短信演示', enabled: false, provider: 'aliyun-sms' },
      { id: 'wechat-mp', name: '微信模板消息', enabled: true, provider: 'wechat' },
    ],
  };
}

export function ssoProviders() {
  if (!ssoEnabled()) return { items: [] };
  return {
    items: [
      { id: 'oidc-demo', name: 'OIDC 演示', enabled: true },
      { id: 'saml-demo', name: 'SAML 演示', enabled: false },
    ],
  };
}

export function copilotChat(state, userId, body) {
  if (!copilotEnabled()) return null;
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!message || [...message].length > 4000) return { error: 'validation' };
  const started = Date.now();
  const view = aiProfilesView(state, userId);
  const active =
    view.activeProfileId != null
      ? view.profiles.find((item) => item.id === view.activeProfileId && item.enabled)
      : undefined;
  const latencyMs = Math.max(1, Date.now() - started);
  const prefix = active ? `【${active.model}】` : '【演示】';
  const reply = `${prefix} 已收到：${message.slice(0, 500)}`;
  return { reply, latencyMs };
}

function seedMenu(s, path, title, icon, permission, sortOrder, pageKey) {
  if (s.menus.some((menu) => menu.path === path)) return;
  const admin = s.roles.find((role) => role.code === 'admin');
  const id = s.next.menus++;
  s.menus.push({
    id,
    parentId: null,
    path,
    title,
    icon,
    permission,
    sortOrder,
    visible: true,
    pageKey,
    type: 'page',
    meta: {},
  });
  if (admin) {
    admin.menuIds = [...new Set([...(admin.menuIds || []), id])].sort((a, b) => a - b);
  }
}

export function ensurePluginsSupport(s) {
  if (!pluginsEnabled()) return;
  seedMenu(s, '/admin/plugins', '插件管理', 'layers', 'menus:read', 58, 'plugins');
}

export function ensureWebhooksSupport(s) {
  if (!webhooksEnabled()) return;
  seedMenu(s, '/admin/webhooks', 'Webhook', 'file', 'audit:read', 59, 'webhooks');
}

export function ensureMessageChannelsSupport(s) {
  if (!messageChannelEnabled()) return;
  seedMenu(s, '/admin/message-channels', '消息通道', 'layers', 'menus:read', 60, 'message-channels');
}