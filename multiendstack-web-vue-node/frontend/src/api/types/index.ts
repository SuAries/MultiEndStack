export interface AdminUser {
  id: string;
  username: string;
  displayName: string;
  email: string;
  roles: string[];
  permissions: string[];
}
export interface UserRow {
  id: number;
  username: string;
  displayName: string;
  email: string;
  enabled: boolean;
  roles: string[];
  phone?: string;
  gender?: 'unknown' | 'male' | 'female';
  deptId?: number | null;
  remark?: string;
  avatar?: string;
  createdAt: string;
}
export interface Role {
  id: number;
  code: string;
  name: string;
  builtIn: boolean;
  enabled?: boolean;
  remark?: string;
  createdAt?: string;
  menuIds?: number[];
  permissions: string[];
}
export interface RoleOption { code: string; name: string; }
export interface Permission { code: string; name: string; module: string; }
export interface Department {
  id: number; parentId: number | null; name: string; sortOrder: number; enabled: boolean;
  createdAt?: string; leader?: string; phone?: string; email?: string; remark?: string;
}
export type DepartmentInput = Omit<Department, 'id' | 'createdAt'>;
export type MenuType = 'directory' | 'page' | 'iframe' | 'external' | 'button';
export interface MenuMeta {
  routeName?: string; redirect?: string; externalUrl?: string;
  keepAlive?: boolean; hiddenTag?: boolean; fixedTag?: boolean; showParent?: boolean;
  activePath?: string; extraIcon?: string; enterTransition?: string; leaveTransition?: string;
  frameLoading?: boolean; authCode?: string;
}
export interface RoleMenuAssignment { menuIds: number[]; menus: Menu[] }
export interface Menu {
  id: number; parentId: number | null; path: string; title: string; icon: string;
  permission: string | null; sortOrder: number; visible: boolean; pageKey: string;
  type?: MenuType; meta?: MenuMeta;
}
export interface PageSettings {
  theme: 'light' | 'dark'; accent: string; layout: 'vertical' | 'horizontal'; tags: boolean; dense: boolean;
}
export interface UserInput {
  username: string; displayName: string; email: string; password?: string; phone?: string;
  gender?: 'unknown' | 'male' | 'female'; deptId?: number | null; remark?: string; avatar?: string;
  enabled: boolean; roles: string[];
}
export interface RoleInput {
  enabled?: boolean; remark?: string; menuIds?: number[]; code: string; name: string; permissions: string[];
}
export type MenuInput = Omit<Menu, 'id'>;
export interface Page<T> { items: T[]; total: number; page: number; size: number; }
export interface Audit { actor: string; action: string; target: string; createdAt: string; }
export interface AuditQuery {
  actor?: string; action?: string; from?: string; to?: string; page?: number; size?: number;
}
export interface SessionRow {
  id: string; userId: number | string | null; username: string; displayName: string;
  expiresAt: string; current: boolean;
}
export interface ObservabilityHealth {
  status: string;
  database: { ok: boolean; mode: string };
  sessionStore: { mode: string; listable: boolean };
  rateLimit: { activeKeys: number; maxKeys: number };
}
export interface AiPromptView {
  id: number; name: string; content: string; variablesJson: string; updatedAt: string;
}
export interface AiKnowledgeView {
  id: number; name: string; sourceUri: string; note: string; updatedAt: string;
}
export interface AiCallView {
  id: number; profileId: number | null; promptId: number | null; model: string; status: string;
  latencyMs: number; errorMessage: string | null; createdAt: string;
}
export interface AiStudioToolView { name: string; description: string; parametersJson: string; }
export interface Dashboard { users: number; enabledUsers: number; roles: number; menus: number; }
export interface PluginView { id: string; name: string; enabled: boolean; version: string; }
export interface WebhookView { id: string; name: string; enabled: boolean; version: string; }
export interface MessageChannelView { id: string; name: string; enabled: boolean; provider: string; }
export interface SsoProviderView { id: string; name: string; enabled: boolean; }
