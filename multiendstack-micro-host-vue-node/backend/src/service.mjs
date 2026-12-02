/** Domain helpers for users, roles, menus, departments, and AI profiles. */
import { lookup } from 'node:dns/promises';
import net from 'node:net';
import { CODES, PAGES, ICONS, DEFAULT_SETTINGS, AI_ENVIRONMENTS } from './config.mjs';
import { invalid, missing, forbidden, email, text, now, usernameOK } from './errors.mjs';
import { passwordHash } from './security.mjs';
function validateUser(b) {
  if (!usernameOK(b.username) || !text(b.displayName, 80) || !email(b.email) || typeof b.enabled !== 'boolean' || !Array.isArray(b.roles) || b.roles.length < 1 || b.roles.length > 20 || !b.roles.every(r => text(r, 64)) || (b.password != null && (typeof b.password !== 'string' || [...b.password].length > 128))) invalid();
}
function validateRole(b) {
  if (!text(b.code, 64, /^[a-z][a-z0-9_-]{1,63}$/) || !text(b.name, 80) || !Array.isArray(b.permissions) || b.permissions.length > 100 || !b.permissions.every(p => text(p, 64))) invalid();
}
function validateMenu(b) {
  if (!text(b.path, 100, /^\/(?:[a-zA-Z0-9_-]+\/?)*$/) || !text(b.title, 80) || !text(b.icon, 40) || (b.permission != null && (typeof b.permission !== 'string' || b.permission.length > 64)) || !Number.isInteger(b.sortOrder) || b.sortOrder < 0 || b.sortOrder > 10000 || typeof b.visible !== 'boolean' || !text(b.pageKey, 30) || (b.parentId != null && (!Number.isSafeInteger(b.parentId) || b.parentId < 1))) invalid();
  if (!PAGES.includes(b.pageKey) || !ICONS.includes(b.icon)) invalid('未知页面组件或图标');
  if (['/', '/login', '/403', '/404', '/profile'].includes(b.path) || b.path.startsWith('/api')) invalid('该路由是系统保留路径');
}

function normalizeAiBaseUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}
function isPrivateIp(address) {
  const ip = String(address || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return true;
  if (ip.startsWith('::ffff:')) return isPrivateIp(ip.slice(7));
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (net.isIPv6(ip)) {
    return ip === '::' || ip === '::1' || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb');
  }
  return false;
}
async function assertSafeAiUrl(baseUrl) {
  let parsed;
  try { parsed = new URL(baseUrl); } catch { invalid('Base URL 无效'); }
  if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) invalid('Base URL 无效');
  if (process.env.MULTIENDSTACK_AI_ALLOW_PRIVATE_URLS === 'true') return baseUrl;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || isPrivateIp(host)) {
    invalid('禁止访问内网或本机 AI 地址（如需访问本地模型请设置 MULTIENDSTACK_AI_ALLOW_PRIVATE_URLS=true）');
  }
  try {
    const records = await lookup(host, { all: true });
    if (records.some((r) => isPrivateIp(r.address))) {
      invalid('目标地址解析为内网或保留 IP，已拦截');
    }
  } catch (error) {
    if (error?.status) throw error;
    invalid(`无法解析目标主机：${host}`);
  }
  return baseUrl;
}
function publicAiProfile(profile) {
  const { apiKey, ...rest } = profile;
  return { ...rest, hasApiKey: !!(apiKey && String(apiKey).trim()) };
}
function aiProfilesView(s, userId) {
  const profiles = [...(s.aiProfiles[userId] || [])].map(publicAiProfile);
  let activeProfileId = s.aiActive[userId] ?? null;
  if (activeProfileId != null && !profiles.some((item) => item.id === activeProfileId)) {
    activeProfileId = null;
    s.aiActive[userId] = null;
  }
  return { profiles, activeProfileId };
}
function validateAiProfileInput(body, existing) {
  if (!text(body.name, 80) || !text(body.providerId, 40) || !text(body.baseUrl, 500) || !text(body.model, 120)) invalid();
  if (body.systemPrompt != null && (typeof body.systemPrompt !== 'string' || [...body.systemPrompt].length > 4000)) invalid();
  if (body.note != null && (typeof body.note !== 'string' || [...body.note].length > 500)) invalid();
  if (!AI_ENVIRONMENTS.has(body.environmentTag) || typeof body.enabled !== 'boolean' || typeof body.isDefault !== 'boolean') invalid();
  const baseUrl = normalizeAiBaseUrl(body.baseUrl);
  try {
    const url = new URL(baseUrl);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) invalid('Base URL 无效');
  } catch {
    invalid('Base URL 无效');
  }
  let apiKey = existing?.apiKey || '';
  if (body.clearApiKey === true) apiKey = '';
  else if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
    if ([...body.apiKey].length > 500) invalid();
    apiKey = body.apiKey.trim();
  }
  return {
    name: body.name.trim(),
    providerId: body.providerId.trim(),
    baseUrl,
    apiKey,
    model: body.model.trim(),
    systemPrompt: typeof body.systemPrompt === 'string' ? body.systemPrompt : '',
    environmentTag: body.environmentTag,
    enabled: body.enabled,
    isDefault: body.isDefault,
    note: typeof body.note === 'string' ? body.note.trim() : '',
  };
}
async function validateAiProfileInputSafe(body, existing) {
  const input = validateAiProfileInput(body, existing);
  await assertSafeAiUrl(input.baseUrl);
  return input;
}
function ensureSeedRolePermissions(s) {
  const seeds = {
    editor: ['dashboard:read', 'users:read', 'users:write'],
    viewer: ['dashboard:read', 'users:read'],
  };
  for (const [code, permissions] of Object.entries(seeds)) {
    const role = s.roles.find((item) => item.code === code);
    if (!role) continue;
    role.permissions = [...new Set([...(role.permissions || []), ...permissions])];
  }
}
function rolePermissions(_s, role) { return role.permissions; }
function actorFor(s, id) {
  const user = s.users.find(u => u.id === id && u.enabled); if (!user) return null;
  const roles = s.roles.filter(r => r.enabled !== false && user.roles.includes(r.code));
  return { id:String(user.id),username:user.username,displayName:user.displayName,email:user.email,phone:user.phone || '',gender:user.gender || 'unknown',deptId:user.deptId ?? null,remark:user.remark || '',avatar:user.avatar || '',roles:roles.map(r => r.code).sort(),permissions:[...new Set(roles.flatMap(r => rolePermissions(s,r)))].sort() };
}
function pcMenus(s, actor) {
  const ids = new Set(s.roles.filter(r => r.enabled !== false && actor.roles.includes(r.code)).flatMap(r => r.menuIds || []));
  return [...s.menus].sort((a,b) => a.sortOrder-b.sortOrder || a.id-b.id).filter(menu => {
    let current = menu; const seen = new Set();
    while (current) { if (seen.has(current.id) || !ids.has(current.id) || (current.permission && !actor.permissions.includes(current.permission)) || (current.type === 'button' && current.meta?.authCode && !actor.permissions.includes(current.meta.authCode))) return false; seen.add(current.id); current = s.menus.find(m => m.id === current.parentId); }
    return true;
  });
}
const optionalText = (b,key,max,fallback='') => { const v = b[key] === undefined ? fallback : b[key]; if (typeof v !== 'string' || [...v].length > max) invalid(); return v; };
function pcUserFields(s,b,old={}) {
  const phone=optionalText(b,'phone',32,old.phone || ''), gender=b.gender === undefined ? old.gender || 'unknown' : b.gender, deptId=b.deptId === undefined ? old.deptId ?? null : b.deptId, remark=optionalText(b,'remark',500,old.remark || ''), avatar=optionalText(b,'avatar',40,old.avatar || 'avatar-1') || 'avatar-1';
  if (!/^[0-9+(). -]*$/.test(phone) || !['unknown','male','female'].includes(gender) || (deptId !== null && (!Number.isSafeInteger(deptId) || !s.departments.some(d => d.id===deptId))) || !/^avatar-(?:[1-9]|1[0-2])$/.test(avatar)) invalid();
  return {phone,gender,deptId,remark,avatar};
}
function grantMenuIds(s, actor, values) {
  if (!Array.isArray(values) || values.length>1000 || values.some(id => !Number.isSafeInteger(id) || id<1)) invalid();
  const allowed = new Set(pcMenus(s,actor).map(m=>m.id));
  for (const id of values) { const m=s.menus.find(v=>v.id===id); if (!m) invalid('菜单不存在'); if (!allowed.has(id) || [m.permission,m.type==='button'?m.meta?.authCode:null].filter(Boolean).some(p=>!actor.permissions.includes(p))) forbidden(); }
  return [...new Set(values)].sort((a,b)=>a-b);
}
function pcRoleFields(s,actor,b,old) {
  const enabled=b.enabled===undefined?old?.enabled!==false:b.enabled, remark=optionalText(b,'remark',500,old?.remark || ''); if(typeof enabled!=='boolean')invalid();
  const defaults=old?.menuIds || s.menus.filter(m=>!m.permission || b.permissions.includes(m.permission)).map(m=>m.id);
  return {enabled,remark,createdAt:old?.createdAt || now(),menuIds:grantMenuIds(s,actor,b.menuIds===undefined?defaults:b.menuIds)};
}
function safeInternalPath(value) { return typeof value==='string' && /^\/(?:[a-zA-Z0-9_-]+\/?)*$/.test(value) && !value.startsWith('/api') && !['/','/login','/403','/404'].includes(value); }
function trustedExternal(value) {
  if (typeof value!=='string' || value.length>1000 || /[\u0000-\u0020\\]/.test(value)) invalid('外部地址无效');
  let u; try { u=new URL(value); } catch { invalid('外部地址无效'); }
  if (!['https:','http:'].includes(u.protocol) || u.username || u.password || u.pathname.startsWith('/api')) invalid('外部地址无效');
  const loopback=['localhost','127.0.0.1','[::1]'].includes(u.hostname);
  const origins=(process.env.MULTIENDSTACK_TRUSTED_EXTERNAL_ORIGINS || '').split(',').map(v=>v.trim()).filter(Boolean);
  if (!loopback && (u.protocol!=='https:' || !origins.includes(u.origin))) invalid('外部地址不在可信来源白名单');
  return u.href;
}
function pcMenuFields(s,actor,b,old) {
  const type=b.type===undefined?old?.type || 'page':b.type;
  if(!['directory','page','iframe','external','button'].includes(type))invalid('菜单类型无效');
  const raw=b.meta===undefined?old?.meta || {}:b.meta;
  if(!raw || typeof raw!=='object' || Array.isArray(raw))invalid();
  const meta={};
  for(const key of ['keepAlive','hiddenTag','fixedTag','showParent','frameLoading']) if(raw[key]!==undefined){if(typeof raw[key]!=='boolean')invalid();meta[key]=raw[key];}
  for(const key of ['routeName','redirect','externalUrl','activePath','extraIcon','enterTransition','leaveTransition','authCode']) if(raw[key]!==undefined){if(typeof raw[key]!=='string' || raw[key].length>(key==='externalUrl'?1000:100))invalid();meta[key]=raw[key];}
  if(meta.routeName && (!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(meta.routeName) || ['login','profile','root','forbidden','not-found'].includes(meta.routeName) || s.menus.some(m=>m.id!==old?.id && m.meta?.routeName===meta.routeName)))invalid('路由名称无效或重复');
  for(const key of ['redirect','activePath']) if(meta[key]) { if(!safeInternalPath(meta[key]))invalid('站内路径无效'); const destination=s.menus.find(m=>m.path===meta[key]); if(!destination || !pcMenus(s,actor).some(m=>m.id===destination.id) || destination.type==='button' || destination.type==='directory')forbidden(); }
  if(meta.authCode && !CODES.includes(meta.authCode))invalid('未知按钮权限');
  if(meta.authCode && !actor.permissions.includes(meta.authCode))forbidden();
  if(type==='button' && !meta.authCode)invalid('按钮必须绑定已登记权限');
  if(meta.externalUrl)meta.externalUrl=trustedExternal(meta.externalUrl);
  if(['iframe','external'].includes(type) && !meta.externalUrl)invalid('请配置可信外部地址');
  if(!['iframe','external'].includes(type))delete meta.externalUrl;
  if(type!=='button')delete meta.authCode;
  return {type,meta,pageKey:type==='page'?b.pageKey:'generic'};
}
function ensureAiSupport(s) {
  s.aiProfiles ||= {};
  s.aiActive ||= {};
  s.next.aiProfiles ||= Math.max(1, ...Object.values(s.aiProfiles).flatMap((list) => list.map((item) => item.id + 1)), 1);
  const admin = s.roles.find((role) => role.code === 'admin');
  if (admin) {
    for (const code of ['ai:read', 'ai:write']) if (!admin.permissions.includes(code)) admin.permissions.push(code);
  }
  if (!s.menus.some((menu) => menu.path === '/ai/settings')) {
    const id = s.next.menus++;
    s.menus.push({
      id,
      parentId: null,
      path: '/ai/settings',
      title: 'AI 接口设置',
      icon: 'settings',
      permission: 'ai:read',
      sortOrder: 55,
      visible: true,
      pageKey: 'ai-settings',
      type: 'page',
      meta: {},
    });
    if (admin) {
      admin.menuIds = [...new Set([...(admin.menuIds || []), id])].sort((a, b) => a - b);
    }
  }
  if (!s.menus.some((menu) => menu.path === '/ai/chat')) {
    const id = s.next.menus++;
    s.menus.push({
      id,
      parentId: null,
      path: '/ai/chat',
      title: 'AI 对话',
      icon: 'chat',
      permission: 'ai:read',
      sortOrder: 54,
      visible: true,
      pageKey: 'ai-chat',
      type: 'page',
      meta: { keepAlive: true },
    });
    if (admin) {
      admin.menuIds = [...new Set([...(admin.menuIds || []), id])].sort((a, b) => a - b);
    }
  } else {
    const chat = s.menus.find((menu) => menu.path === '/ai/chat');
    if (chat && (!chat.meta || typeof chat.meta !== 'object' || chat.meta.keepAlive == null)) {
      chat.meta = { ...(chat.meta && typeof chat.meta === 'object' ? chat.meta : {}), keepAlive: true };
    }
  }
}

function ensureObservabilitySupport(s) {
  const admin = s.roles.find((role) => role.code === 'admin');
  if (admin) {
    for (const code of ['sessions:read', 'sessions:write', 'audit:read']) {
      if (!admin.permissions.includes(code)) admin.permissions.push(code);
    }
  }
  if (process.env.MULTIENDSTACK_FEATURE_OBSERVABILITY !== 'true') return;
  if (!s.menus.some((menu) => menu.path === '/observability')) {
    const id = s.next.menus++;
    s.menus.push({
      id, parentId: null, path: '/observability', title: '可观测中心', icon: 'monitor',
      permission: 'audit:read', sortOrder: 48, visible: true, pageKey: 'observability', type: 'page', meta: {},
    });
    if (admin) admin.menuIds = [...new Set([...(admin.menuIds || []), id])].sort((a, b) => a - b);
  }
}

function ensureMicroRegistrySupport(s) {
  if (process.env.MULTIENDSTACK_FEATURE_MICRO_REGISTRY !== 'true') return;
  if (s.menus.some((menu) => menu.path === '/micro-registry')) return;
  const admin = s.roles.find((role) => role.code === 'admin');
  const id = s.next.menus++;
  s.menus.push({
    id, parentId: null, path: '/micro-registry', title: '微应用注册表', icon: 'layers',
    permission: 'menus:read', sortOrder: 46, visible: true, pageKey: 'micro-registry', type: 'page', meta: {},
  });
  if (admin) admin.menuIds = [...new Set([...(admin.menuIds || []), id])].sort((a, b) => a - b);
}

function notificationsEnabled() {
  return process.env.MULTIENDSTACK_FEATURE_NOTIFICATIONS === 'true';
}

function myNotifications(actor) {
  if (!notificationsEnabled()) return { items: [] };
  const base = Date.now();
  return {
    items: [
      {
        id: 1,
        title: '欢迎使用 MultiEndStack',
        body: '系统通知已开启；可在个人中心查看账号安全提醒。',
        level: 'info',
        createdAt: new Date(base - 2 * 60 * 60 * 1000).toISOString(),
        read: false,
      },
      {
        id: 2,
        title: '安全提醒',
        body: '若密码长期未更新，请在「我的 → 账号安全」中修改。',
        level: 'warning',
        createdAt: new Date(base - 24 * 60 * 60 * 1000).toISOString(),
        read: true,
      },
      {
        id: 3,
        title: `${actor.username}，你的会话将在空闲两小时后过期`,
        body: '长时间离开请主动退出登录。',
        level: 'info',
        createdAt: new Date(base - 25 * 60 * 1000).toISOString(),
        read: false,
      },
    ],
  };
}

export { ensureAiStudioSupport } from './ai_studio.mjs';

function ensureDesktopDiagSupport(s) {
  if (process.env.MULTIENDSTACK_FEATURE_DESKTOP_DIAG !== 'true') return;
  if (s.menus.some((menu) => menu.path === '/desktop-diag')) return;
  const admin = s.roles.find((role) => role.code === 'admin');
  const id = s.next.menus++;
  s.menus.push({
    id, parentId: null, path: '/desktop-diag', title: '桌面自检', icon: 'monitor',
    permission: 'dashboard:read', sortOrder: 47, visible: true, pageKey: 'desktop-diag', type: 'page', meta: {},
  });
  if (admin) admin.menuIds = [...new Set([...(admin.menuIds || []), id])].sort((a, b) => a - b);
}

export {
  validateUser, validateRole, validateMenu, rolePermissions, actorFor, pcMenus, pcUserFields, grantMenuIds, pcRoleFields,
  safeInternalPath, trustedExternal, pcMenuFields, normalizeAiBaseUrl, assertSafeAiUrl, publicAiProfile, aiProfilesView, validateAiProfileInput, validateAiProfileInputSafe, ensureSeedRolePermissions, ensureAiSupport, ensureObservabilitySupport, ensureMicroRegistrySupport, ensureDesktopDiagSupport, optionalText,
  notificationsEnabled, myNotifications,
};
