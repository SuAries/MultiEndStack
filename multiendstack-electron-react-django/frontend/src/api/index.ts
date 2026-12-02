export { HttpError, http } from '../utils/http';
export * from './types';
export { runtime, onUnauthorized, refreshCsrf } from './runtime';
export * as loginApi from './login';
export * as meApi from './me';
export * as userApi from './user';
export * as roleApi from './role';
export * as menuApi from './menu';
export * as departmentApi from './department';
export * as dashboardApi from './dashboard';
export * as auditApi from './audit';
export * as sessionApi from './session';
export * as observabilityApi from './observability';
export * from './ai-config';
export * from './ai-providers';
export * from './ai-chat-styles';
export * as aiStudioApi from './ai-studio';
export * as pluginApi from './plugin';
export * as webhookApi from './webhook';
export * as messageChannelApi from './message-channel';
export * as copilotApi from './copilot';

import * as login from './login';
import * as me from './me';
import * as user from './user';
import * as role from './role';
import * as menu from './menu';
import * as department from './department';
import * as dashboard from './dashboard';
import * as audit from './audit';
import * as session from './session';
import * as observability from './observability';
import * as aiConfig from './ai-config';
import * as aiStudio from './ai-studio';
import * as plugin from './plugin';
import * as webhook from './webhook';
import * as messageChannel from './message-channel';
import * as copilot from './copilot';
import { HttpError } from '../utils/http';

/** Compatibility facade — prefer `@/api/<module>` imports in new code. */
export const api = {
  login: login.login,
  logout: login.logout,
  me: login.me,
  menus: me.menus,
  settings: me.settings,
  saveSettings: me.saveSettings,
  profile: me.profile,
  password: me.password,
  users: user.users,
  saveUser: user.saveUser,
  deleteUser: user.deleteUser,
  assignUserRoles: user.assignUserRoles,
  resetUserPassword: user.resetUserPassword,
  setUserEnabled: user.setUserEnabled,
  deleteUsers: user.deleteUsers,
  departments: department.departments,
  departmentOptions: department.departmentOptions,
  saveDepartment: department.saveDepartment,
  deleteDepartment: department.deleteDepartment,
  roles: role.roles,
  roleOptions: role.roleOptions,
  permissions: role.permissions,
  permissionOptions: role.permissionOptions,
  saveRole: role.saveRole,
  deleteRole: role.deleteRole,
  roleMenus: role.roleMenus,
  saveRoleMenus: role.saveRoleMenus,
  allMenus: menu.allMenus,
  saveMenu: menu.saveMenu,
  deleteMenu: menu.deleteMenu,
  dashboard: dashboard.dashboard,
  audit: audit.audit,
  auditSearch: audit.auditSearch,
  sessions: session.sessions,
  revokeSession: session.revokeSession,
  observabilityHealth: observability.observabilityHealth,
  aiProfiles: aiConfig.aiProfiles,
  createAiProfile: aiConfig.createAiProfile,
  saveAiProfile: aiConfig.saveAiProfile,
  deleteAiProfile: aiConfig.deleteAiProfile,
  setActiveAiProfile: aiConfig.setActiveAiProfile,
  testAiProfile: aiConfig.testAiProfile,
  testAiConnection: aiConfig.testAiConnection,
  probeAiModels: aiConfig.probeAiModels,
  aiChat: aiConfig.aiChat,
  aiChatStream: aiConfig.aiChatStream,
  aiStudioPrompts: aiStudio.aiStudioPrompts,
  createAiStudioPrompt: aiStudio.createAiStudioPrompt,
  saveAiStudioPrompt: aiStudio.saveAiStudioPrompt,
  deleteAiStudioPrompt: aiStudio.deleteAiStudioPrompt,
  aiStudioKnowledge: aiStudio.aiStudioKnowledge,
  createAiStudioKnowledge: aiStudio.createAiStudioKnowledge,
  deleteAiStudioKnowledge: aiStudio.deleteAiStudioKnowledge,
  aiStudioCalls: aiStudio.aiStudioCalls,
  createAiStudioCall: aiStudio.createAiStudioCall,
  aiStudioTools: aiStudio.aiStudioTools,
  plugins: plugin.plugins,
  webhooks: webhook.webhooks,
  messageChannels: messageChannel.messageChannels,
  ssoProviders: login.ssoProviders,
  copilotChat: copilot.copilotChat,
};

export function errorMessage(error: unknown): string {
  if (error instanceof HttpError) {
    const details = error.details as { message?: unknown; fields?: unknown } | undefined;
    if (typeof details?.message === 'string') {
      const fields = Array.isArray(details.fields)
        ? details.fields.filter((field): field is string => typeof field === 'string')
        : [];
      return fields.length ? `${details.message}（${fields.join('、')}）` : details.message;
    }
    if (error.status === 401) return '登录已过期，请重新登录';
    if (error.status === 403) {
      const text = typeof details?.message === 'string' ? details.message : '';
      if (/凭据|csrf|CSRF|刷新重试|页面凭据/i.test(text)) return '页面凭据已过期，请刷新页面后重试';
      return text || '没有执行此操作的权限，请确认当前账号角色后重试';
    }
    if (error.code === 'NETWORK') return '暂时无法连接服务，请检查后端后重试';
    if (error.code === 'TIMEOUT') return '请求超时：模型响应较慢或网络不稳定，请稍后重试';
    if (error.status >= 500) return '服务暂时不可用，请稍后重试';
    if (error.code === 'PARSE') return '服务返回的内容异常，请稍后重试';
    return error.message || '请求失败，请稍后重试';
  }
  return error instanceof Error ? error.message : '未知错误';
}
